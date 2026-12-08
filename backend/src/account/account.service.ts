import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { diffObjects } from '../audit/diff-objects';
import type { AuthContext, AuthInterface, AuthRole } from '../auth/auth.types';
import {
  encryptIdentityDocument,
  decryptIdentityDocument,
} from '../common/identity-encryption';
import { hashIdentityDocument } from '../common/identity-hash';
import {
  normalizeMedicalLicense,
  normalizePhone,
  validateIdentityDocument,
} from '../common/identity-validation';
import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateAccountDto, UpdatePreferencesDto } from './dto/account.dto';

const EMAIL_CHANGE_TTL_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_IDENTIFIER_MESSAGE =
  'One or more identifiers are already in use';

@Injectable()
export class AccountService {
  private readonly identityKey: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {
    this.identityKey = config.getOrThrow<string>('NATIONAL_ID_HASH_KEY');
  }

  async getAccount(context: AuthContext) {
    const user = await this.prisma.user.findFirst({
      where: { id: context.userId, status: 'active' },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        title: true,
        gender: true,
        phoneNumber: true,
        identityDocumentType: true,
        identityDocumentNumberEncrypted: true,
        medicalLicenseNumber: true,
        hospitalMemberships: {
          where: {
            status: 'active',
            hospital: { status: 'active' },
          },
          select: {
            hospitalId: true,
            email: { select: { email: true } },
            hospital: { select: { id: true, nameEn: true } },
            roles: {
              where: { revokedAt: null },
              select: { role: true },
              orderBy: { role: 'asc' },
            },
          },
          orderBy: { hospital: { nameEn: 'asc' } },
        },
      },
    });
    if (!user) throw new NotFoundException();

    const hospitals = user.hospitalMemberships.map((membership) => ({
      hospitalId: membership.hospital.id,
      hospitalName: membership.hospital.nameEn,
      email: membership.email.email,
      roles: membership.roles.map(({ role }) => role),
    }));
    const currentHospital =
      hospitals.find(({ hospitalId }) => hospitalId === context.hospitalId) ??
      null;
    const identityDocumentNumber = user.identityDocumentNumberEncrypted
      ? decryptIdentityDocument(
          user.identityDocumentNumberEncrypted,
          this.identityKey,
        )
      : null;

    return {
      firstName: user.firstName,
      lastName: user.lastName,
      title: user.title,
      gender: user.gender,
      phoneNumber: user.phoneNumber,
      identityDocumentType: user.identityDocumentType,
      identityDocumentNumber: maskValue(identityDocumentNumber),
      medicalLicenseNumber: maskValue(user.medicalLicenseNumber),
      hospitals,
      currentHospital,
      currentRole: context.role,
    };
  }

  async getUploadActivity(context: AuthContext) {
    if (!context.hospitalId) throw new ForbiddenException();
    const now = new Date();
    const dateParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const localPart = (type: Intl.DateTimeFormatPartTypes) =>
      dateParts.find((part) => part.type === type)?.value ?? '';
    const yearText = localPart('year');
    const monthText = localPart('month');
    const dayText = localPart('day');
    const localDate = `${yearText}-${monthText}-${dayText}`;
    const startUtc = new Date(
      Date.UTC(Number(yearText), Number(monthText) - 1, Number(dayText), -7),
    );
    const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
    const where = {
      capturedBy: context.userId,
      hospitalId: context.hospitalId,
      status: 'active',
      deletedAt: null,
      createdAt: { gte: startUtc, lt: endUtc },
    };
    const [statusCounts, latest] = await Promise.all([
      this.prisma.photo.groupBy({
        by: ['uploadStatus'],
        where,
        _count: { _all: true },
      }),
      this.prisma.photo.findFirst({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { createdAt: true },
      }),
    ]);
    const uploadStatusCounts = Object.fromEntries(
      statusCounts.map(({ uploadStatus, _count }) => [
        uploadStatus,
        _count._all,
      ]),
    );
    return {
      localDate,
      photosUploadedToday: statusCounts.reduce(
        (total, { _count }) => total + _count._all,
        0,
      ),
      lastUploadAt: latest?.createdAt ?? null,
      uploadStatusCounts,
    };
  }

  async updateAccount(
    context: AuthContext,
    request: Request,
    input: UpdateAccountDto,
  ) {
    if (
      input.roles !== undefined ||
      input.status !== undefined ||
      input.email !== undefined
    ) {
      throw new BadRequestException(
        'Roles, status, and email cannot be changed through this endpoint',
      );
    }
    if (
      ![
        input.firstName,
        input.lastName,
        input.title,
        input.gender,
        input.phoneNumber,
        input.identityDocumentType,
        input.identityDocumentNumber,
        input.medicalLicenseNumber,
      ].some((value) => value !== undefined)
    ) {
      throw new BadRequestException('At least one account field is required');
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const current = await tx.user.findFirst({
            where: { id: context.userId, status: 'active' },
          });
          if (!current) throw new NotFoundException();

          if (
            (input.title !== undefined ||
              input.medicalLicenseNumber !== undefined) &&
            context.role !== 'doctor'
          ) {
            throw new BadRequestException(
              'Title and medical license are only available to doctors',
            );
          }

          const data: Prisma.UserUpdateInput = {};
          if (input.firstName !== undefined)
            data.firstName = requiredText(input.firstName, 'firstName', 60);
          if (input.lastName !== undefined)
            data.lastName = requiredText(input.lastName, 'lastName', 60);
          if (input.title !== undefined)
            data.title = optionalText(input.title, 'title', 40);
          if (input.gender !== undefined) {
            if (
              input.gender !== null &&
              !['male', 'female', 'other'].includes(input.gender)
            ) {
              throw new BadRequestException('Gender is invalid');
            }
            data.gender = input.gender;
          }
          if (input.phoneNumber !== undefined) {
            data.phoneNumber = normalizePhone(input.phoneNumber);
          }

          const identityChanged =
            input.identityDocumentType !== undefined ||
            input.identityDocumentNumber !== undefined;
          let identityDocumentType = current.identityDocumentType;
          let identityDocumentNumberHash = current.identityDocumentNumberHash;
          let identityDocumentNumberEncrypted =
            current.identityDocumentNumberEncrypted;
          if (identityChanged) {
            const requestedType =
              input.identityDocumentType === undefined
                ? current.identityDocumentType
                : input.identityDocumentType;
            const number = input.identityDocumentNumber;
            if (requestedType === null || requestedType === undefined) {
              if (number?.trim()) {
                throw new BadRequestException(
                  'Identity document type is required',
                );
              }
              identityDocumentType = null;
              identityDocumentNumberHash = null;
              identityDocumentNumberEncrypted = null;
            } else if (number !== undefined) {
              if (number === null || !number.trim()) {
                identityDocumentType = null;
                identityDocumentNumberHash = null;
                identityDocumentNumberEncrypted = null;
              } else {
                const normalized = number.trim().toUpperCase();
                validateIdentityDocument(requestedType, normalized);
                identityDocumentType = requestedType;
                identityDocumentNumberHash = hashIdentityDocument(
                  normalized,
                  this.identityKey,
                );
                identityDocumentNumberEncrypted = encryptIdentityDocument(
                  normalized,
                  this.identityKey,
                );
              }
            } else if (requestedType !== current.identityDocumentType) {
              throw new BadRequestException(
                'Identity document type and number must be updated together',
              );
            }
            data.identityDocumentType = identityDocumentType;
            data.identityDocumentNumberHash = identityDocumentNumberHash;
            data.identityDocumentNumberEncrypted =
              identityDocumentNumberEncrypted;
          }

          let medicalLicenseNumber = current.medicalLicenseNumber;
          if (input.medicalLicenseNumber !== undefined) {
            medicalLicenseNumber =
              input.medicalLicenseNumber === null ||
              !input.medicalLicenseNumber.trim()
                ? null
                : normalizeMedicalLicense(input.medicalLicenseNumber);
            data.medicalLicenseNumber = medicalLicenseNumber;
          }

          await this.assertIdentifiersAvailable(
            tx,
            context.userId,
            identityChanged ? identityDocumentNumberHash : undefined,
            input.medicalLicenseNumber !== undefined
              ? medicalLicenseNumber
              : undefined,
          );
          const updated = await tx.user.update({
            where: { id: context.userId },
            data: { ...data, updatedAt: new Date() },
          });
          const changes = diffObjects(
            profileAuditValues(current),
            profileAuditValues(updated),
            {
              redact: [
                'identityDocumentNumberHash',
                'identityDocumentNumberEncrypted',
                'medicalLicenseNumber',
              ],
            },
          );
          if (Object.keys(changes).length) {
            await this.audit.record(
              {
                ...auditActor(context, request),
                action: AuditAction.UPDATED,
                itemType: AuditItemType.USER,
                itemId: context.userId,
                changes,
              },
              tx,
            );
          }
          return this.getAccountFromTransaction(tx, context);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw duplicateIdentifier();
      }
      throw error;
    }
  }

  async requestEmailChange(
    context: AuthContext,
    hospitalId: string,
    rawEmail: string,
  ) {
    const newEmail = normalizeEmail(rawEmail);
    const token = randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + EMAIL_CHANGE_TTL_MS);
    let requestId: string;
    try {
      requestId = await this.prisma.$transaction(
        async (tx) => {
          const membership = await tx.hospitalMembership.findFirst({
            where: {
              userId: context.userId,
              hospitalId,
              status: 'active',
              hospital: { status: 'active' },
            },
            include: { email: true },
          });
          if (!membership) throw new NotFoundException();
          if (membership.email.email.toLowerCase() === newEmail.toLowerCase()) {
            throw new BadRequestException(
              'The new email must differ from the current email',
            );
          }
          await this.assertEmailAvailable(tx, context.userId, newEmail);
          await tx.emailChangeRequest.updateMany({
            where: {
              membershipId: membership.id,
              confirmedAt: null,
              cancelledAt: null,
            },
            data: { cancelledAt: now },
          });
          const change = await tx.emailChangeRequest.create({
            data: {
              userId: context.userId,
              membershipId: membership.id,
              newEmail,
              tokenHash,
              requestedBy: context.userId,
              expiresAt,
            },
            select: { id: true },
          });
          return change.id;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) throw duplicateIdentifier();
      throw error;
    }

    const frontendUrl = this.config
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/+$/, '');
    await this.email.sendEmailChangeConfirmation({
      email: newEmail,
      confirmationLink: `${frontendUrl}/confirm-email?token=${encodeURIComponent(token)}`,
      expiresAt,
    });
    return { id: requestId, status: 'pending', expiresAt };
  }

  async confirmEmailChange(request: Request, token: string) {
    const now = new Date();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const change = await tx.emailChangeRequest.findUnique({
          where: { tokenHash: hashToken(token) },
          include: {
            user: { select: { id: true, status: true } },
            membership: {
              include: {
                hospital: { select: { status: true } },
                email: { select: { email: true } },
                roles: {
                  where: { revokedAt: null },
                  select: { role: true },
                  orderBy: { role: 'asc' },
                },
              },
            },
          },
        });
        if (
          !change ||
          change.confirmedAt ||
          change.cancelledAt ||
          change.expiresAt <= now ||
          change.user.status !== 'active' ||
          !change.membership ||
          change.membership.status !== 'active' ||
          change.membership.hospital.status !== 'active' ||
          change.membership.roles.length === 0
        ) {
          throw invalidEmailChange();
        }

        await this.assertEmailAvailable(tx, change.userId, change.newEmail);
        const claimed = await tx.emailChangeRequest.updateMany({
          where: {
            id: change.id,
            confirmedAt: null,
            cancelledAt: null,
            expiresAt: { gt: now },
          },
          data: { confirmedAt: now },
        });
        if (claimed.count !== 1) throw invalidEmailChange();

        const existingEmail = await tx.userEmailAddress.findFirst({
          where: { userId: change.userId, email: change.newEmail },
          select: { id: true, verifiedAt: true },
        });
        let emailAddressId: string;
        if (existingEmail) {
          emailAddressId = existingEmail.id;
          if (!existingEmail.verifiedAt) {
            await tx.userEmailAddress.update({
              where: { id: existingEmail.id },
              data: { verifiedAt: now },
            });
          }
        } else {
          emailAddressId = (
            await tx.userEmailAddress.create({
              data: {
                userId: change.userId,
                email: change.newEmail,
                verifiedAt: now,
              },
              select: { id: true },
            })
          ).id;
        }
        await tx.hospitalMembership.update({
          where: { id: change.membership.id },
          data: { emailAddressId, updatedAt: now },
        });

        const role = change.membership.roles[0].role as AuthRole;
        const authInterface = interfaceForRole(role);
        await this.audit.record(
          {
            userId: change.userId,
            roleAtTime: role,
            hospitalId: change.membership.hospitalId,
            sessionId: null,
            interface: authInterface,
            device: request.get('user-agent')?.slice(0, 255) ?? null,
            ipAddress: request.ip ?? null,
            action: AuditAction.UPDATED,
            itemType: AuditItemType.USER,
            itemId: change.userId,
            changes: diffObjects(
              { hospitalEmail: change.membership.email.email },
              { hospitalEmail: change.newEmail },
            ),
          },
          tx,
        );
        return { status: 'confirmed' as const };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) throw duplicateIdentifier();
      throw error;
    }
  }

  async getPreferences(context: AuthContext, hospitalId: string) {
    await this.assertMembership(this.prisma, context.userId, hospitalId);
    const preference = await this.prisma.userHospitalPreference.findUnique({
      where: {
        userId_hospitalId: { userId: context.userId, hospitalId },
      },
    });
    return {
      hospitalId,
      language: preference?.language ?? 'en',
      defaultImagingMode: preference?.defaultImagingMode ?? null,
      gallerySortOrder: preference?.gallerySortOrder ?? null,
      notificationSettings: preference?.notificationSettings ?? {},
    };
  }

  async updatePreferences(
    context: AuthContext,
    hospitalId: string,
    input: UpdatePreferencesDto,
  ) {
    if (
      ![
        input.language,
        input.defaultImagingMode,
        input.gallerySortOrder,
        input.notificationSettings,
      ].some((value) => value !== undefined)
    ) {
      throw new BadRequestException('At least one preference is required');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.assertMembership(tx, context.userId, hospitalId);
      const preference = await tx.userHospitalPreference.upsert({
        where: {
          userId_hospitalId: { userId: context.userId, hospitalId },
        },
        create: {
          userId: context.userId,
          hospitalId,
          language: input.language ?? 'en',
          defaultImagingMode: input.defaultImagingMode ?? null,
          gallerySortOrder: input.gallerySortOrder ?? null,
          notificationSettings:
            input.notificationSettings === undefined ||
            input.notificationSettings === null
              ? {}
              : (input.notificationSettings as Prisma.InputJsonValue),
        },
        update: {
          ...(input.language !== undefined ? { language: input.language } : {}),
          ...(input.defaultImagingMode !== undefined
            ? { defaultImagingMode: input.defaultImagingMode }
            : {}),
          ...(input.gallerySortOrder !== undefined
            ? { gallerySortOrder: input.gallerySortOrder }
            : {}),
          ...(input.notificationSettings !== undefined
            ? {
                notificationSettings:
                  input.notificationSettings === null
                    ? {}
                    : (input.notificationSettings as Prisma.InputJsonValue),
              }
            : {}),
        },
      });
      return {
        hospitalId,
        language: preference.language ?? 'en',
        defaultImagingMode: preference.defaultImagingMode,
        gallerySortOrder: preference.gallerySortOrder,
        notificationSettings: preference.notificationSettings ?? {},
      };
    });
  }

  private async getAccountFromTransaction(
    tx: Prisma.TransactionClient,
    context: AuthContext,
  ) {
    const user = await tx.user.findFirst({
      where: { id: context.userId, status: 'active' },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        title: true,
        gender: true,
        phoneNumber: true,
        identityDocumentType: true,
        identityDocumentNumberEncrypted: true,
        medicalLicenseNumber: true,
        hospitalMemberships: {
          where: {
            status: 'active',
            hospital: { status: 'active' },
          },
          select: {
            hospitalId: true,
            email: { select: { email: true } },
            hospital: { select: { id: true, nameEn: true } },
            roles: {
              where: { revokedAt: null },
              select: { role: true },
              orderBy: { role: 'asc' },
            },
          },
          orderBy: { hospital: { nameEn: 'asc' } },
        },
      },
    });
    if (!user) throw new NotFoundException();
    return {
      firstName: user.firstName,
      lastName: user.lastName,
      title: user.title,
      gender: user.gender,
      phoneNumber: user.phoneNumber,
      identityDocumentType: user.identityDocumentType,
      identityDocumentNumber: maskValue(
        user.identityDocumentNumberEncrypted
          ? decryptIdentityDocument(
              user.identityDocumentNumberEncrypted,
              this.identityKey,
            )
          : null,
      ),
      medicalLicenseNumber: maskValue(user.medicalLicenseNumber),
      hospitals: user.hospitalMemberships.map((membership) => ({
        hospitalId: membership.hospital.id,
        hospitalName: membership.hospital.nameEn,
        email: membership.email.email,
        roles: membership.roles.map(({ role }) => role),
      })),
      currentHospital:
        user.hospitalMemberships
          .filter(({ hospitalId }) => hospitalId === context.hospitalId)
          .map(({ hospital }) => ({
            hospitalId: hospital.id,
            hospitalName: hospital.nameEn,
          }))[0] ?? null,
      currentRole: context.role,
    };
  }

  private async assertIdentifiersAvailable(
    tx: Prisma.TransactionClient,
    userId: string,
    identityHash: string | null | undefined,
    medicalLicenseNumber: string | null | undefined,
  ) {
    const identifiers: Prisma.UserWhereInput[] = [];
    if (identityHash) {
      identifiers.push({ identityDocumentNumberHash: identityHash });
    }
    if (medicalLicenseNumber) {
      identifiers.push({
        medicalLicenseNumber: {
          equals: medicalLicenseNumber,
          mode: 'insensitive',
        },
      });
    }
    if (!identifiers.length) return;
    const duplicate = await tx.user.findFirst({
      where: {
        id: { not: userId },
        status: 'active',
        OR: identifiers,
      },
      select: { id: true },
    });
    if (duplicate) throw duplicateIdentifier();
  }

  private async assertEmailAvailable(
    tx: Prisma.TransactionClient,
    userId: string,
    email: string,
  ) {
    const duplicate = await tx.userEmailAddress.findFirst({
      where: {
        email,
        isUserActive: true,
        userId: { not: userId },
      },
      select: { id: true },
    });
    if (duplicate) throw duplicateIdentifier();
  }

  private async assertMembership(
    client: Prisma.TransactionClient | PrismaService,
    userId: string,
    hospitalId: string,
  ) {
    const membership = await client.hospitalMembership.findFirst({
      where: {
        userId,
        hospitalId,
        status: 'active',
        hospital: { status: 'active' },
      },
      select: { id: true },
    });
    if (!membership) throw new NotFoundException();
  }
}

function profileAuditValues(user: {
  firstName: string;
  lastName: string;
  title: string | null;
  gender: string | null;
  phoneNumber: string | null;
  identityDocumentType: string | null;
  identityDocumentNumberHash: string | null;
  identityDocumentNumberEncrypted: Uint8Array | null;
  medicalLicenseNumber: string | null;
}) {
  return {
    firstName: user.firstName,
    lastName: user.lastName,
    title: user.title,
    gender: user.gender,
    phoneNumber: user.phoneNumber,
    identityDocumentType: user.identityDocumentType,
    identityDocumentNumberHash: user.identityDocumentNumberHash,
    identityDocumentNumberEncrypted: user.identityDocumentNumberEncrypted
      ? '[encrypted]'
      : null,
    medicalLicenseNumber: user.medicalLicenseNumber,
  };
}

function requiredText(
  value: string | null,
  field: string,
  maxLength: number,
): string {
  const normalized = value?.trim() ?? '';
  if (!normalized || normalized.length > maxLength) {
    throw new BadRequestException(`${field} is invalid`);
  }
  return normalized;
}

function optionalText(
  value: string | null,
  field: string,
  maxLength: number,
): string | null {
  if (value === null || !value.trim()) return null;
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    throw new BadRequestException(`${field} is invalid`);
  }
  return normalized;
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function maskValue(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${'*'.repeat(value.length - 4)}${value.slice(-4)}`;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function duplicateIdentifier() {
  return new ConflictException({
    code: 'DUPLICATE_IDENTIFIER',
    message: DUPLICATE_IDENTIFIER_MESSAGE,
  });
}

function invalidEmailChange() {
  return new GoneException({
    code: 'EMAIL_CHANGE_INVALID',
    message: 'Email change link is invalid or expired',
  });
}

function isUniqueConstraintError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function auditActor(context: AuthContext, request: Request) {
  return {
    userId: context.userId,
    roleAtTime: context.role,
    hospitalId: context.hospitalId,
    sessionId: context.sessionId,
    interface: context.interface,
    device: request.get('user-agent')?.slice(0, 255) ?? null,
    ipAddress: request.ip ?? null,
  };
}

function interfaceForRole(role: AuthRole): AuthInterface {
  return role === 'hospital_admin' ? 'hospital_admin_web' : 'app';
}
