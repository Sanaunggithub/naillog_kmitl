import {
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { Request } from 'express';
import type { AuthContext, AuthRole } from '../auth/auth.types';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import type { AuditEntry } from '../audit/audit.types';
import { encryptIdentityDocument } from '../common/identity-encryption';
import { hashIdentityDocument } from '../common/identity-hash';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import type { AcceptNewInvitationDto } from './dto/accept-new-invitation.dto';
import type { AcceptExistingInvitationDto } from './dto/accept-existing-invitation.dto';
import type { CreateHospitalInvitationDto } from './dto/create-hospital-invitation.dto';
import type { CreateSystemInvitationDto } from './dto/create-system-invitation.dto';
import type { ListInvitationsDto } from './dto/list-invitations.dto';

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const HOSPITAL_ROLES: AuthRole[] = [
  'hospital_admin',
  'hospital_staff',
  'doctor',
];
const GENERIC_LOGIN_ERROR = 'The details you entered are incorrect';
const BCRYPT_COST = 12;

type AcceptanceInvitation = Prisma.InvitationGetPayload<{
  include: {
    roles: { select: { role: true } };
    sender: { select: { firstName: true; lastName: true } };
    hospital: { select: { id: true; nameEn: true } };
  };
}>;

interface InvitationMailData {
  email: string;
  token: string;
  expiresAt: Date;
  hospitalName: string | null;
  message: string | null;
}

@Injectable()
export class InvitationsService {
  private readonly identityHashKey: string;
  private readonly dummyPasswordHash = bcrypt.hash(
    'not-a-real-user-password',
    BCRYPT_COST,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {
    this.identityHashKey = this.config.getOrThrow<string>(
      'NATIONAL_ID_HASH_KEY',
    );
  }

  async preview(token: string) {
    const invitation = await this.findInvitationByToken(token);
    this.assertUsable(invitation);
    const activeAccount = await this.prisma.userEmailAddress.findFirst({
      where: {
        email: invitation.email,
        isUserActive: true,
        user: { status: 'active' },
      },
      select: { id: true },
    });
    return {
      sender: `${invitation.sender.firstName} ${invitation.sender.lastName}`,
      hospital: invitation.hospital?.nameEn ?? null,
      roles: invitation.roles.map(({ role }) => role),
      expiresAt: invitation.expiresAt,
      suggestedFlow: activeAccount ? 'existing' : 'new',
    };
  }

  async acceptNew(input: AcceptNewInvitationDto, request: Request) {
    if (!input.acceptTerms) {
      throw new BadRequestException('Terms must be accepted');
    }
    validatePassword(input.password);
    const email = normalizeEmail(input.email ?? '');
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
    const now = new Date();

    try {
      const loginInterface = await this.prisma.$transaction(
        async (tx) => {
          const invitation = await this.findInvitationByToken(input.token, tx);
          this.assertUsable(invitation);
          const activeAccount = await tx.userEmailAddress.findFirst({
            where: {
              email: invitation.email,
              isUserActive: true,
              user: { status: 'active' },
            },
            select: { id: true },
          });
          if (activeAccount) throw wrongFlow();

          const roles = invitation.roles.map(({ role }) => role as AuthRole);
          validateInvitationScope(invitation, roles);
          const userEmail = email || invitation.email;
          const identity = getIdentityDocument(input, this.identityHashKey);
          const license = normalizeLicense(
            input.personalInfo.medicalLicenseNumber,
            roles,
          );
          validatePersonalInfo(input, roles);
          await this.assertIdentifiersAvailable(
            tx,
            userEmail,
            identity?.hash ?? null,
            license,
          );

          const updatedInvitation = await tx.invitation.updateMany({
            where: {
              id: invitation.id,
              status: 'pending',
              expiresAt: { gt: now },
            },
            data: {
              status: 'accepted',
              acceptedAt: now,
            },
          });
          if (updatedInvitation.count !== 1) {
            this.assertUsable(invitation);
            throw usedInvitation();
          }

          const user = await tx.user.create({
            data: {
              passwordHash,
              firstName: input.personalInfo.firstName.trim(),
              lastName: input.personalInfo.lastName.trim(),
              title: cleanOptional(input.personalInfo.title),
              gender: input.personalInfo.gender,
              phoneNumber: normalizePhone(input.personalInfo.phoneNumber),
              identityDocumentType: identity?.type,
              identityDocumentNumberEncrypted: identity
                ? encryptIdentityDocument(identity.value, this.identityHashKey)
                : undefined,
              identityDocumentNumberHash: identity?.hash,
              medicalLicenseNumber: license ?? undefined,
              termsVersion: input.termsVersion.trim(),
              termsAcceptedAt: now,
            },
            select: { id: true },
          });
          const emailAddress = await tx.userEmailAddress.create({
            data: { userId: user.id, email: userEmail },
            select: { id: true },
          });

          if (invitation.hospitalId) {
            await tx.hospitalMembership.create({
              data: {
                userId: user.id,
                hospitalId: invitation.hospitalId,
                emailAddressId: emailAddress.id,
                roles: {
                  create: roles.map((role) => ({
                    role,
                    grantedBy: user.id,
                  })),
                },
              },
            });
          } else {
            await tx.systemAdminGrant.create({
              data: {
                userId: user.id,
                emailAddressId: emailAddress.id,
                grantedBy: user.id,
              },
            });
          }

          await tx.invitation.update({
            where: { id: invitation.id },
            data: { acceptedBy: user.id },
          });
          await this.audit.record(
            this.acceptanceAudit(
              user.id,
              invitation,
              roles,
              loginInterfaceFor(roles),
              request,
            ),
            tx,
          );
          return loginInterfaceFor(roles);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return { accepted: true, loginInterface };
    } catch (error) {
      if (isUniqueConstraintError(error)) throw duplicateIdentifier();
      throw error;
    }
  }

  async acceptExisting(input: AcceptExistingInvitationDto, request: Request) {
    const invitation = await this.findInvitationByToken(input.token);
    this.assertUsable(invitation);
    const roles = invitation.roles.map(({ role }) => role as AuthRole);
    validateInvitationScope(invitation, roles);
    const invitedAddress = await this.prisma.userEmailAddress.findFirst({
      where: {
        email: invitation.email,
        isUserActive: true,
        user: { status: 'active' },
      },
      select: { id: true },
    });
    if (!invitedAddress) throw wrongFlow();

    const user = await this.findActiveUserByIdentifier(input.identifier);
    const passwordMatches = await bcrypt.compare(
      input.password,
      user?.passwordHash ?? (await this.dummyPasswordHash),
    );
    if (!user || user.status !== 'active' || !passwordMatches) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    const ownsInvitedEmail = await this.prisma.userEmailAddress.findFirst({
      where: {
        userId: user.id,
        email: invitation.email,
        isUserActive: true,
      },
      select: { id: true },
    });
    if (!ownsInvitedEmail) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    const emailForHospital = normalizeEmail(input.emailForHospital);
    const now = new Date();
    try {
      const loginInterface = await this.prisma.$transaction(
        async (tx) => {
          const currentInvitation = await this.findInvitationByToken(
            input.token,
            tx,
          );
          this.assertUsable(currentInvitation);
          const activeAccount = await tx.userEmailAddress.findFirst({
            where: {
              email: currentInvitation.email,
              isUserActive: true,
              user: { status: 'active' },
            },
            select: { id: true },
          });
          if (!activeAccount) throw wrongFlow();
          const currentUser = await tx.user.findFirst({
            where: { id: user.id, status: 'active' },
            select: { id: true },
          });
          const ownsAddress = await tx.userEmailAddress.findFirst({
            where: {
              userId: user.id,
              email: currentInvitation.email,
              isUserActive: true,
            },
            select: { id: true },
          });
          if (!currentUser || !ownsAddress) {
            throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
          }

          if (currentInvitation.hospitalId) {
            const existingEmail = await tx.userEmailAddress.findFirst({
              where: {
                userId: user.id,
                email: emailForHospital,
              },
              select: { id: true, isUserActive: true },
            });
            let emailAddressId: string;
            if (existingEmail) {
              if (!existingEmail.isUserActive) {
                await tx.userEmailAddress.update({
                  where: { id: existingEmail.id },
                  data: { isUserActive: true },
                });
              }
              emailAddressId = existingEmail.id;
            } else {
              const collision = await tx.userEmailAddress.findFirst({
                where: { email: emailForHospital, isUserActive: true },
                select: { id: true },
              });
              if (collision) throw duplicateIdentifier();
              const createdEmail = await tx.userEmailAddress.create({
                data: { userId: user.id, email: emailForHospital },
                select: { id: true },
              });
              emailAddressId = createdEmail.id;
            }

            const membership = await tx.hospitalMembership.findUnique({
              where: {
                userId_hospitalId: {
                  userId: user.id,
                  hospitalId: currentInvitation.hospitalId,
                },
              },
              select: { id: true },
            });
            const membershipId = membership
              ? (
                  await tx.hospitalMembership.update({
                    where: { id: membership.id },
                    data: {
                      emailAddressId,
                      status: 'active',
                      updatedAt: now,
                    },
                    select: { id: true },
                  })
                ).id
              : (
                  await tx.hospitalMembership.create({
                    data: {
                      userId: user.id,
                      hospitalId: currentInvitation.hospitalId,
                      emailAddressId,
                    },
                    select: { id: true },
                  })
                ).id;

            const existingRoles = await tx.membershipRole.findMany({
              where: {
                membershipId,
                role: { in: roles.filter(isHospitalRole) },
                revokedAt: null,
              },
              select: { role: true },
            });
            const rolesToAdd = roles.filter(
              (role) =>
                isHospitalRole(role) &&
                !existingRoles.some((existing) => existing.role === role),
            );
            if (rolesToAdd.length) {
              await tx.membershipRole.createMany({
                data: rolesToAdd.map((role) => ({
                  membershipId,
                  role,
                  grantedBy: user.id,
                })),
              });
            }
          } else {
            const activeGrant = await tx.systemAdminGrant.findFirst({
              where: { userId: user.id, revokedAt: null },
              select: { id: true },
            });
            if (!activeGrant) {
              await tx.systemAdminGrant.create({
                data: {
                  userId: user.id,
                  emailAddressId: ownsAddress.id,
                  grantedBy: user.id,
                },
              });
            }
          }

          const accepted = await tx.invitation.updateMany({
            where: {
              id: currentInvitation.id,
              status: 'pending',
              expiresAt: { gt: now },
            },
            data: {
              status: 'accepted',
              acceptedAt: now,
              acceptedBy: user.id,
            },
          });
          if (accepted.count !== 1) {
            this.assertUsable(currentInvitation);
            throw usedInvitation();
          }
          await this.audit.record(
            this.acceptanceAudit(
              user.id,
              currentInvitation,
              roles,
              loginInterfaceFor(roles),
              request,
            ),
            tx,
          );
          return loginInterfaceFor(roles);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return { accepted: true, loginInterface };
    } catch (error) {
      if (isUniqueConstraintError(error)) throw duplicateIdentifier();
      throw error;
    }
  }

  private async findInvitationByToken(
    token: string,
    client: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<AcceptanceInvitation> {
    const invitation = await client.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        roles: { select: { role: true } },
        sender: { select: { firstName: true, lastName: true } },
        hospital: { select: { id: true, nameEn: true } },
      },
    });
    if (!invitation) throw new NotFoundException();
    return invitation;
  }

  private assertUsable(invitation: AcceptanceInvitation): void {
    if (invitation.status === 'revoked') {
      throw invitationGone(
        'INVITATION_REVOKED',
        'This invitation has been revoked',
      );
    }
    if (invitation.status === 'accepted') {
      throw invitationGone(
        'INVITATION_USED',
        'This invitation was already used',
      );
    }
    if (
      invitation.status === 'expired' ||
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      throw invitationGone('INVITATION_EXPIRED', 'This invitation has expired');
    }
  }

  private async assertIdentifiersAvailable(
    tx: Prisma.TransactionClient,
    email: string,
    identityHash: string | null,
    license: string | null,
  ): Promise<void> {
    const [existingEmail, existingIdentity, existingLicense] =
      await Promise.all([
        tx.userEmailAddress.findFirst({
          where: { email, isUserActive: true },
          select: { id: true },
        }),
        identityHash
          ? tx.user.findFirst({
              where: {
                status: 'active',
                identityDocumentNumberHash: identityHash,
              },
              select: { id: true },
            })
          : null,
        license
          ? tx.user.findFirst({
              where: {
                status: 'active',
                medicalLicenseNumber: { equals: license, mode: 'insensitive' },
              },
              select: { id: true },
            })
          : null,
      ]);
    if (existingEmail || existingIdentity || existingLicense) {
      throw duplicateIdentifier();
    }
  }

  private async findActiveUserByIdentifier(identifier: string) {
    const normalized = identifier.trim();
    if (isEmail(normalized)) {
      const emailAddress = await this.prisma.userEmailAddress.findFirst({
        where: {
          email: normalized,
          isUserActive: true,
          user: { status: 'active' },
        },
        include: { user: true },
      });
      if (emailAddress) return emailAddress.user;
    }

    const identityUser = await this.prisma.user.findFirst({
      where: {
        status: 'active',
        identityDocumentNumberHash: hashIdentityDocument(
          normalized,
          this.identityHashKey,
        ),
      },
    });
    if (identityUser) return identityUser;

    return this.prisma.user.findFirst({
      where: {
        status: 'active',
        medicalLicenseNumber: { equals: normalized, mode: 'insensitive' },
      },
    });
  }

  private acceptanceAudit(
    userId: string,
    invitation: AcceptanceInvitation,
    roles: AuthRole[],
    authInterface: 'app' | 'hospital_admin_web' | 'system_admin_web',
    request: Request,
  ): AuditEntry {
    const userAgent = request.get('user-agent');
    return {
      userId,
      roleAtTime: acceptedRole(roles),
      hospitalId: invitation.hospitalId,
      sessionId: null,
      action: AuditAction.INVITATION_ACCEPTED,
      itemType: AuditItemType.INVITATION,
      itemId: invitation.id,
      changes: {
        roles,
        acceptedAt: new Date().toISOString(),
      },
      interface: authInterface,
      device: userAgent?.slice(0, 255) ?? null,
      ipAddress: request.ip ?? null,
    };
  }

  async createSystemInvitation(
    context: AuthContext,
    request: Request,
    input: CreateSystemInvitationDto,
  ) {
    const role = input.roles[0] as AuthRole | undefined;
    if (
      input.roles.length !== 1 ||
      (role === 'system_admin' && input.hospitalId) ||
      (role === 'hospital_admin' && !input.hospitalId) ||
      (role !== 'system_admin' && role !== 'hospital_admin')
    ) {
      throw new ConflictException({
        code: 'INVALID_INVITATION_SCOPE',
        message:
          'Invite either a system administrator without a hospital or a hospital administrator at a hospital',
      });
    }

    return this.createInvitation(context, request, {
      email: input.email,
      hospitalId: input.hospitalId ?? null,
      roles: [role],
      message: null,
    });
  }

  async createHospitalInvitation(
    context: AuthContext,
    request: Request,
    input: CreateHospitalInvitationDto,
  ) {
    const hospitalId = context.hospitalId;
    if (!hospitalId) {
      throw new NotFoundException();
    }
    if (
      !input.roles.every((role) => HOSPITAL_ROLES.includes(role as AuthRole))
    ) {
      throw new ConflictException({
        code: 'INVALID_INVITATION_ROLES',
        message: 'One or more invitation roles are not allowed',
      });
    }

    return this.createInvitation(context, request, {
      email: input.email,
      hospitalId,
      roles: input.roles as AuthRole[],
      message: input.message?.trim() || null,
    });
  }

  async list(
    context: AuthContext,
    query: ListInvitationsDto,
    hospitalId: string | null,
  ) {
    this.assertScope(context, hospitalId);
    const take = query.limit ?? 20;
    const invitations = await this.prisma.invitation.findMany({
      where: hospitalId === null ? {} : { hospitalId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: take + 1,
      include: {
        roles: { select: { role: true } },
        sender: { select: { id: true, firstName: true, lastName: true } },
        hospital: { select: { id: true, nameEn: true } },
      },
    });
    const hasMore = invitations.length > take;
    const page = hasMore ? invitations.slice(0, take) : invitations;
    const now = new Date();
    return {
      items: page.map((invitation) => ({
        id: invitation.id,
        email: invitation.email,
        hospitalId: invitation.hospitalId,
        hospitalName: invitation.hospital?.nameEn ?? null,
        roles: invitation.roles.map(({ role }) => role),
        status: effectiveStatus(invitation.status, invitation.expiresAt, now),
        sender: {
          id: invitation.sender.id,
          name: `${invitation.sender.firstName} ${invitation.sender.lastName}`,
        },
        createdAt: invitation.createdAt,
        expiresAt: invitation.expiresAt,
        acceptedAt: invitation.acceptedAt,
        revokedAt: invitation.revokedAt,
      })),
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async resend(
    context: AuthContext,
    request: Request,
    id: string,
    hospitalId: string | null,
  ) {
    this.assertScope(context, hospitalId);
    const now = new Date();
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const expiresAt = new Date(now.getTime() + INVITATION_LIFETIME_MS);
    const mailData = await this.prisma.$transaction(
      async (tx) => {
        const invitation = await this.findScopedInvitation(tx, id, hospitalId);
        assertPending(invitation.status, invitation.expiresAt, now);
        const updated = await tx.invitation.updateMany({
          where: {
            id,
            status: 'pending',
            expiresAt: { gt: now },
            ...(hospitalId === null ? {} : { hospitalId }),
          },
          data: { tokenHash, expiresAt },
        });
        if (updated.count !== 1) throw notPending();

        await this.audit.record(
          this.auditEntry(
            context,
            request,
            invitation.id,
            AuditAction.INVITATION_RESENT,
            {
              email: invitation.email,
              roles: invitation.roles.map(({ role }) => role),
              expiresAt: expiresAt.toISOString(),
            },
          ),
          tx,
        );
        return {
          email: invitation.email,
          token,
          expiresAt,
          hospitalName: invitation.hospital?.nameEn ?? null,
          message: invitation.message,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.sendInvitation(mailData);
    return { id, status: 'pending', expiresAt };
  }

  async revoke(
    context: AuthContext,
    request: Request,
    id: string,
    hospitalId: string | null,
  ) {
    this.assertScope(context, hospitalId);
    const now = new Date();
    await this.prisma.$transaction(
      async (tx) => {
        const invitation = await this.findScopedInvitation(tx, id, hospitalId);
        assertPending(invitation.status, invitation.expiresAt, now);
        const updated = await tx.invitation.updateMany({
          where: {
            id,
            status: 'pending',
            expiresAt: { gt: now },
            ...(hospitalId === null ? {} : { hospitalId }),
          },
          data: {
            status: 'revoked',
            revokedAt: now,
            revokedBy: context.userId,
          },
        });
        if (updated.count !== 1) throw notPending();
        await this.audit.record(
          this.auditEntry(
            context,
            request,
            invitation.id,
            AuditAction.INVITATION_REVOKED,
            {
              email: invitation.email,
              roles: invitation.roles.map(({ role }) => role),
            },
          ),
          tx,
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return { id, status: 'revoked', revokedAt: now };
  }

  private async createInvitation(
    context: AuthContext,
    request: Request,
    input: {
      email: string;
      hospitalId: string | null;
      roles: AuthRole[];
      message: string | null;
    },
  ) {
    if (
      (context.interface === 'system_admin_web' &&
        context.hospitalId !== null) ||
      (context.interface !== 'system_admin_web' &&
        (!context.hospitalId || context.hospitalId !== input.hospitalId))
    ) {
      throw new NotFoundException();
    }
    const email = input.email.trim().toLowerCase();
    const now = new Date();
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const expiresAt = new Date(now.getTime() + INVITATION_LIFETIME_MS);
    const mailData = await this.prisma.$transaction(
      async (tx) => {
        const hospital = input.hospitalId
          ? await tx.hospital.findFirst({
              where: { id: input.hospitalId, status: 'active' },
              select: { id: true, nameEn: true },
            })
          : null;
        if (input.hospitalId && !hospital) throw new NotFoundException();
        await this.assertNoExistingMembership(
          tx,
          email,
          input.hospitalId,
          input.roles,
        );

        const activePending = await tx.invitation.findMany({
          where: {
            email,
            hospitalId: input.hospitalId,
            status: 'pending',
            expiresAt: { gt: now },
          },
          select: { id: true, roles: { select: { role: true } } },
        });
        for (const previous of activePending) {
          await tx.invitation.update({
            where: { id: previous.id },
            data: {
              status: 'revoked',
              revokedAt: now,
              revokedBy: context.userId,
            },
          });
          await this.audit.record(
            this.auditEntry(
              context,
              request,
              previous.id,
              AuditAction.INVITATION_REVOKED,
              {
                reason: 'replaced',
                email,
                roles: previous.roles.map(({ role }) => role),
              },
            ),
            tx,
          );
        }

        const invitation = await tx.invitation.create({
          data: {
            email,
            hospitalId: input.hospitalId,
            senderUserId: context.userId,
            message: input.message,
            tokenHash,
            expiresAt,
            roles: { create: input.roles.map((role) => ({ role })) },
          },
          select: { id: true },
        });
        await this.audit.record(
          this.auditEntry(
            context,
            request,
            invitation.id,
            AuditAction.INVITATION_SENT,
            {
              email,
              roles: input.roles,
              expiresAt: expiresAt.toISOString(),
            },
          ),
          tx,
        );

        return {
          email,
          token,
          expiresAt,
          hospitalName: hospital?.nameEn ?? null,
          message: input.message,
          invitationId: invitation.id,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.sendInvitation(mailData);
    return {
      id: mailData.invitationId,
      email,
      status: 'pending',
      roles: input.roles,
      createdAt: now,
      expiresAt,
    };
  }

  private async assertNoExistingMembership(
    tx: Prisma.TransactionClient,
    email: string,
    hospitalId: string | null,
    roles: AuthRole[],
  ): Promise<void> {
    const emailAddress = await tx.userEmailAddress.findFirst({
      where: {
        email,
        isUserActive: true,
        user: { status: 'active' },
      },
      select: {
        userId: true,
        user: {
          select: {
            systemAdminGrants: {
              where: { revokedAt: null },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
    if (!emailAddress) return;

    if (hospitalId === null) {
      if (
        roles.includes('system_admin') &&
        emailAddress.user.systemAdminGrants.length
      ) {
        throw alreadyHasRoles();
      }
      return;
    }

    const membership = await tx.hospitalMembership.findFirst({
      where: {
        userId: emailAddress.userId,
        hospitalId,
        status: 'active',
      },
      select: {
        roles: {
          where: { revokedAt: null },
          select: { role: true },
        },
      },
    });
    if (!membership) return;
    const heldRoles = new Set(membership.roles.map(({ role }) => role));
    if (roles.every((role) => heldRoles.has(role))) throw alreadyHasRoles();
    throw new ConflictException({
      code: 'ALREADY_MEMBER',
      message:
        'This user is already a member; use the role management endpoint',
    });
  }

  private assertScope(context: AuthContext, hospitalId: string | null): void {
    if (
      (context.interface === 'system_admin_web' && hospitalId !== null) ||
      (context.interface !== 'system_admin_web' &&
        (!hospitalId || hospitalId !== context.hospitalId))
    ) {
      throw new NotFoundException();
    }
  }

  private async findScopedInvitation(
    tx: Prisma.TransactionClient,
    id: string,
    hospitalId: string | null,
  ) {
    const invitation = await tx.invitation.findFirst({
      where: { id, ...(hospitalId === null ? {} : { hospitalId }) },
      include: {
        roles: { select: { role: true } },
        hospital: { select: { nameEn: true } },
      },
    });
    if (!invitation) throw new NotFoundException();
    return invitation;
  }

  private auditEntry(
    context: AuthContext,
    request: Request,
    invitationId: string,
    action: AuditAction,
    changes: Prisma.InputJsonObject,
  ) {
    return {
      ...buildAuditContext(context, request),
      action,
      itemType: AuditItemType.INVITATION,
      itemId: invitationId,
      changes,
    };
  }

  private async sendInvitation(
    data: InvitationMailData & { invitationId?: string },
  ) {
    const frontendUrl = this.config.getOrThrow<string>('FRONTEND_URL');
    await this.email.sendInvitation({
      email: data.email,
      invitationLink: `${frontendUrl.replace(/\/+$/, '')}/accept-invitation?token=${encodeURIComponent(data.token)}`,
      hospitalName: data.hospitalName,
      message: data.message,
      expiresAt: data.expiresAt,
    });
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function validatePersonalInfo(
  input: AcceptNewInvitationDto,
  roles: AuthRole[],
): void {
  const personalInfo = input.personalInfo;
  if (!personalInfo.firstName.trim() || !personalInfo.lastName.trim()) {
    throw new BadRequestException('First and last name are required');
  }
  if (
    personalInfo.title &&
    (!roles.includes('doctor') || !personalInfo.title.trim())
  ) {
    throw new BadRequestException('Title is only available for doctors');
  }
  if (personalInfo.gender && !roles.some(isClinicalRole)) {
    throw new BadRequestException('Gender is not valid for the invited role');
  }
  if (
    personalInfo.identityDocumentNumber &&
    !roles.some((role) => ['hospital_admin', 'hospital_staff'].includes(role))
  ) {
    throw new BadRequestException(
      'An identity document is not valid for the invited role',
    );
  }
}

function getIdentityDocument(
  input: AcceptNewInvitationDto,
  identityHashKey: string,
): {
  type: 'thai_national_id' | 'passport';
  value: string;
  hash: string;
} | null {
  const { identityDocumentType, identityDocumentNumber } = input.personalInfo;
  if (!identityDocumentType && !identityDocumentNumber) return null;
  if (!identityDocumentType || !identityDocumentNumber?.trim()) {
    throw new BadRequestException(
      'Identity document type and number must be provided together',
    );
  }

  const value = identityDocumentNumber.trim().toUpperCase();
  if (
    identityDocumentType === 'thai_national_id' &&
    !isValidThaiNationalId(value)
  ) {
    throw new BadRequestException('Thai national ID is invalid');
  }
  if (
    identityDocumentType === 'passport' &&
    !/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{6,20}$/.test(value)
  ) {
    throw new BadRequestException('Passport number is invalid');
  }
  return {
    type: identityDocumentType as 'thai_national_id' | 'passport',
    value,
    hash: hashIdentityDocument(value, identityHashKey),
  };
}

function isValidThaiNationalId(value: string): boolean {
  if (!/^\d{13}$/.test(value)) return false;
  const sum = [...value.slice(0, 12)].reduce(
    (total, digit, index) => total + Number(digit) * (13 - index),
    0,
  );
  return (11 - (sum % 11)) % 10 === Number(value[12]);
}

function normalizeLicense(
  value: string | undefined,
  roles: AuthRole[],
): string | null {
  if (!value?.trim()) return null;
  if (!roles.includes('doctor')) {
    throw new BadRequestException('Medical license is only valid for doctors');
  }
  const normalized = value.trim().toUpperCase();
  if (!/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{2,30}$/.test(normalized)) {
    throw new BadRequestException('Medical license number is invalid');
  }
  return normalized;
}

function normalizePhone(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  const compact = value.trim().replace(/[\s()-]/g, '');
  const normalized = compact.startsWith('+')
    ? compact
    : compact.startsWith('0')
      ? `+66${compact.slice(1)}`
      : compact.startsWith('66')
        ? `+${compact}`
        : `+66${compact}`;
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new BadRequestException('Phone number is invalid');
  }
  return normalized;
}

function validatePassword(password: string): void {
  if (
    password.length < 8 ||
    !/[A-Za-z]/.test(password) ||
    !/\d/.test(password)
  ) {
    throw new BadRequestException(
      'Password must be at least 8 characters and contain letters and numbers',
    );
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function cleanOptional(value: string | undefined): string | null {
  return value?.trim() || null;
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isClinicalRole(role: AuthRole): boolean {
  return role === 'doctor' || role === 'hospital_staff';
}

function isHospitalRole(
  role: AuthRole,
): role is 'hospital_admin' | 'hospital_staff' | 'doctor' {
  return HOSPITAL_ROLES.includes(role);
}

function validateInvitationScope(
  invitation: AcceptanceInvitation,
  roles: AuthRole[],
): void {
  const isSystemInvitation =
    invitation.hospitalId === null &&
    roles.length === 1 &&
    roles[0] === 'system_admin';
  const isHospitalInvitation =
    invitation.hospitalId !== null &&
    roles.length > 0 &&
    roles.every(isHospitalRole);
  if (!isSystemInvitation && !isHospitalInvitation) {
    throw new ConflictException({
      code: 'INVALID_INVITATION_SCOPE',
      message: 'Invitation roles do not match its scope',
    });
  }
}

function loginInterfaceFor(
  roles: AuthRole[],
): 'app' | 'hospital_admin_web' | 'system_admin_web' {
  if (roles.includes('system_admin')) return 'system_admin_web';
  if (roles.includes('hospital_admin')) return 'hospital_admin_web';
  return 'app';
}

function acceptedRole(roles: AuthRole[]): AuthRole {
  if (roles.includes('system_admin')) return 'system_admin';
  if (roles.includes('hospital_admin')) return 'hospital_admin';
  if (roles.includes('doctor')) return 'doctor';
  return 'hospital_staff';
}

function invitationGone(code: string, message: string): GoneException {
  return new GoneException({ code, message });
}

function wrongFlow(): ConflictException {
  return new ConflictException({
    code: 'WRONG_FLOW',
    message: 'Use the other invitation acceptance flow',
  });
}

function duplicateIdentifier(): ConflictException {
  return new ConflictException({
    code: 'DUPLICATE_IDENTIFIER',
    message: 'One or more values are already in use',
  });
}

function usedInvitation(): GoneException {
  return invitationGone('INVITATION_USED', 'This invitation was already used');
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

function effectiveStatus(
  status: string,
  expiresAt: Date,
  now: Date,
): 'pending' | 'accepted' | 'expired' | 'revoked' {
  if (status === 'pending' && expiresAt <= now) return 'expired';
  return status as 'pending' | 'accepted' | 'revoked';
}

function assertPending(status: string, expiresAt: Date, now: Date): void {
  if (status !== 'pending' || expiresAt <= now) throw notPending();
}

function notPending(): ConflictException {
  return new ConflictException({
    code: 'INVITATION_NOT_PENDING',
    message: 'Only pending invitations can be changed',
  });
}

function alreadyHasRoles(): ConflictException {
  return new ConflictException({
    code: 'ALREADY_HAS_ROLES',
    message: 'This user already has all offered roles',
  });
}
