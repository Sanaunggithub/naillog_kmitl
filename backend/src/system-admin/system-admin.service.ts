import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  StreamableFile,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { hashIdentityDocument } from '../common/identity-hash';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import {
  createAuditCsvStream,
  isPatientRecordAuditLog,
  parseAuditExportMaxRows,
  streamAuditExportRows,
} from '../audit/audit-export';
import { AuditService } from '../audit/audit.service';
import { buildAuditContext } from '../audit/audit-context';
import type { AuditEntry } from '../audit/audit.types';
import type { AuthContext } from '../auth/auth.types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AssignHospitalAdminDto,
  AssignSystemAdminDto,
  CreateHospitalDto,
  ListAuditLogsDto,
  ListHospitalsDto,
  ListUsersDto,
  UpdateHospitalDto,
} from './dto/system-admin.dto';

const USER_ADMIN_INCLUDE = {
  emails: { select: { id: true, email: true, isUserActive: true } },
  systemAdminGrants: {
    where: { revokedAt: null },
    select: {
      id: true,
      emailAddressId: true,
      email: { select: { isUserActive: true } },
    },
  },
  hospitalMemberships: {
    include: {
      hospital: { select: { id: true, nameEn: true, status: true } },
      roles: {
        where: { revokedAt: null },
        select: { role: true },
      },
    },
    orderBy: { hospital: { nameEn: 'asc' as const } },
  },
} satisfies Prisma.UserInclude;

type UserAdminView = Prisma.UserGetPayload<{
  include: typeof USER_ADMIN_INCLUDE;
}>;
type DbClient = PrismaService | Prisma.TransactionClient;

@Injectable()
export class SystemAdminService {
  private readonly identityHashKey: string;
  private readonly auditExportMaxRows: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.identityHashKey = config.getOrThrow<string>('NATIONAL_ID_HASH_KEY');
    this.auditExportMaxRows = parseAuditExportMaxRows(
      config.get<string>('AUDIT_EXPORT_MAX_ROWS'),
    );
  }

  async createHospital(
    context: AuthContext,
    request: Request,
    input: CreateHospitalDto,
  ) {
    const data = {
      nameEn: requiredText(input.nameEn, 'nameEn'),
      address: requiredText(input.address, 'address'),
      phoneNumber: input.phone,
    };
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await this.assertHospitalNameAvailable(tx, data.nameEn);
          const hospital = await tx.hospital.create({
            data: { ...data, createdBy: context.userId },
          });
          await this.recordAudit(
            context,
            request,
            tx,
            AuditItemType.HOSPITAL,
            hospital.id,
            AuditAction.CREATED,
            {
              new: {
                nameEn: hospital.nameEn,
                address: hospital.address,
                phone: hospital.phoneNumber,
              },
            },
            hospital.id,
          );
          return {
            ...hospital,
            counts: await this.hospitalCounts(tx, hospital.id),
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) throw hospitalNameConflict();
      throw error;
    }
  }

  async listHospitals(query: ListHospitalsDto) {
    const where: Prisma.HospitalWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search?.trim()
        ? { nameEn: { contains: query.search.trim(), mode: 'insensitive' } }
        : {}),
    };
    const page = await this.prisma.hospital.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: query.limit + 1,
    });
    const hasMore = page.length > query.limit;
    const items = await Promise.all(
      page.slice(0, query.limit).map(async (hospital) => ({
        ...hospital,
        counts: await this.hospitalCounts(this.prisma, hospital.id),
      })),
    );
    return {
      items,
      nextCursor: hasMore ? (page[query.limit - 1]?.id ?? null) : null,
    };
  }

  async getHospital(id: string) {
    const hospital = await this.prisma.hospital.findUnique({ where: { id } });
    if (!hospital) throw new NotFoundException();
    return {
      ...hospital,
      counts: await this.hospitalCounts(this.prisma, hospital.id),
    };
  }

  async updateHospital(
    context: AuthContext,
    request: Request,
    id: string,
    input: UpdateHospitalDto,
  ) {
    const data: Prisma.HospitalUpdateInput = {};
    if (input.nameEn !== undefined)
      data.nameEn = requiredText(input.nameEn, 'nameEn');
    if (input.address !== undefined)
      data.address = requiredText(input.address, 'address');
    if (input.phone !== undefined) data.phoneNumber = input.phone;
    if (!Object.keys(data).length) {
      throw new BadRequestException('At least one hospital field is required');
    }
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const current = await tx.hospital.findFirst({
            where: { id, status: 'active' },
          });
          if (!current) throw new NotFoundException();
          if (typeof data.nameEn === 'string') {
            await this.assertHospitalNameAvailable(tx, data.nameEn, id);
          }
          const updated = await tx.hospital.update({
            where: { id },
            data: { ...data, updatedAt: new Date() },
          });
          await this.recordAudit(
            context,
            request,
            tx,
            AuditItemType.HOSPITAL,
            id,
            AuditAction.UPDATED,
            {
              old: hospitalAuditValues(current),
              new: hospitalAuditValues(updated),
            },
            id,
          );
          return { ...updated, counts: await this.hospitalCounts(tx, id) };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) throw hospitalNameConflict();
      throw error;
    }
  }

  async deleteHospital(
    context: AuthContext,
    request: Request,
    id: string,
    reason?: string,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const hospital = await tx.hospital.findFirst({
          where: { id, status: 'active' },
        });
        if (!hospital) throw new NotFoundException();
        const counts = await this.hospitalCounts(tx, id);
        const now = new Date();
        const deleted = await tx.hospital.update({
          where: { id },
          data: {
            status: 'deleted',
            deletedAt: now,
            deletedBy: context.userId,
            updatedAt: now,
          },
        });
        await this.recordAudit(
          context,
          request,
          tx,
          AuditItemType.HOSPITAL,
          id,
          AuditAction.SOFT_DELETED,
          {
            old: hospitalAuditValues(hospital),
            new: { status: 'deleted', reason: reason?.trim() || null },
          },
          id,
        );
        return {
          id: deleted.id,
          status: deleted.status,
          deletedAt: deleted.deletedAt,
          counts: { users: counts.users, patients: counts.patients },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async restoreHospital(context: AuthContext, request: Request, id: string) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const hospital = await tx.hospital.findFirst({
            where: { id, status: 'deleted' },
          });
          if (!hospital) throw new NotFoundException();
          await this.assertHospitalNameAvailable(tx, hospital.nameEn, id);
          const restored = await tx.hospital.update({
            where: { id },
            data: {
              status: 'active',
              deletedAt: null,
              deletedBy: null,
              updatedAt: new Date(),
            },
          });
          await this.recordAudit(
            context,
            request,
            tx,
            AuditItemType.HOSPITAL,
            id,
            AuditAction.RESTORED,
            { old: { status: 'deleted' }, new: { status: 'active' } },
            id,
          );
          return { ...restored, counts: await this.hospitalCounts(tx, id) };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) throw hospitalNameConflict();
      throw error;
    }
  }

  async listUsers(query: ListUsersDto) {
    const where = this.userSearchWhere(query);
    const page = await this.prisma.user.findMany({
      where,
      include: USER_ADMIN_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: query.limit + 1,
    });
    const hasMore = page.length > query.limit;
    return {
      items: page.slice(0, query.limit).map((user) => this.userResult(user)),
      nextCursor: hasMore ? (page[query.limit - 1]?.id ?? null) : null,
    };
  }

  async getUser(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: USER_ADMIN_INCLUDE,
    });
    if (!user) throw new NotFoundException();
    return this.userResult(user);
  }

  async assignSystemAdmin(
    context: AuthContext,
    request: Request,
    userId: string,
    input: AssignSystemAdminDto,
  ) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const user = await tx.user.findFirst({
            where: { id: userId, status: 'active' },
            select: { id: true },
          });
          if (!user) throw new NotFoundException();
          const email = await tx.userEmailAddress.findFirst({
            where: {
              userId,
              email: input.email,
              isUserActive: true,
            },
            select: { id: true },
          });
          if (!email) {
            throw new BadRequestException(
              'Email must be an active address of this user',
            );
          }
          const current = await tx.systemAdminGrant.findFirst({
            where: { userId, revokedAt: null },
          });
          if (current) return { userId, systemAdmin: true };
          const revoked = await tx.systemAdminGrant.findFirst({
            where: { userId },
          });
          if (revoked) {
            await tx.systemAdminGrant.update({
              where: { id: revoked.id },
              data: {
                emailAddressId: email.id,
                grantedBy: context.userId,
                grantedAt: new Date(),
                revokedAt: null,
                revokedBy: null,
              },
            });
          } else {
            await tx.systemAdminGrant.create({
              data: {
                userId,
                emailAddressId: email.id,
                grantedBy: context.userId,
              },
            });
          }
          await this.recordAudit(
            context,
            request,
            tx,
            AuditItemType.USER,
            userId,
            AuditAction.ROLE_ADDED,
            { role: 'system_admin', emailAddressId: email.id },
          );
          return { userId, systemAdmin: true };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw conflict('ALREADY_ASSIGNED', 'The user already has this role');
      }
      throw error;
    }
  }

  async removeSystemAdmin(
    context: AuthContext,
    request: Request,
    userId: string,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const grant = await tx.systemAdminGrant.findFirst({
          where: {
            userId,
            revokedAt: null,
            email: { isUserActive: true },
            user: { status: 'active' },
          },
        });
        if (!grant) throw new NotFoundException();
        const activeAdmins = await this.activeSystemAdminCount(tx);
        if (activeAdmins <= 1) {
          throw conflict(
            'LAST_SYSTEM_ADMIN',
            'The last active system administrator cannot be removed',
          );
        }
        const now = new Date();
        await tx.systemAdminGrant.update({
          where: { id: grant.id },
          data: { revokedAt: now, revokedBy: context.userId },
        });
        await this.recordAudit(
          context,
          request,
          tx,
          AuditItemType.USER,
          userId,
          AuditAction.ROLE_REMOVED,
          { role: 'system_admin' },
        );
        return { userId, systemAdmin: false };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async assignHospitalAdmin(
    context: AuthContext,
    request: Request,
    userId: string,
    hospitalId: string,
    input: AssignHospitalAdminDto,
  ) {
    try {
      const outcome = await this.prisma.$transaction(
        async (tx) => {
          const user = await tx.user.findFirst({
            where: { id: userId, status: 'active' },
            select: { id: true },
          });
          if (!user) throw new NotFoundException();
          const hospital = await tx.hospital.findFirst({
            where: { id: hospitalId, status: 'active' },
            select: { id: true },
          });
          if (!hospital) throw new NotFoundException();
          const membership = await tx.hospitalMembership.findUnique({
            where: { userId_hospitalId: { userId, hospitalId } },
          });
          if (!membership && !input.email) {
            throw new BadRequestException(
              'Email is required when the user is not yet a member',
            );
          }
          let emailAddressId = membership?.emailAddressId;
          let emailActivatedOrCreated = false;
          if (input.email) {
            const priorEmail = await tx.userEmailAddress.findFirst({
              where: { userId, email: input.email },
              select: { isUserActive: true },
            });
            emailActivatedOrCreated = !priorEmail || !priorEmail.isUserActive;
            emailAddressId = await this.ensureUserEmail(
              tx,
              userId,
              input.email,
            );
          }
          if (!emailAddressId) {
            throw new BadRequestException(
              'The membership must have an active email address',
            );
          }
          const hospitalEmailChanged =
            !!membership && membership.emailAddressId !== emailAddressId;
          const now = new Date();
          const existingRole = membership
            ? await tx.membershipRole.findFirst({
                where: {
                  membershipId: membership.id,
                  role: 'hospital_admin',
                  revokedAt: null,
                },
              })
            : null;
          const membershipChanged =
            !membership ||
            membership.status !== 'active' ||
            membership.emailAddressId !== emailAddressId;
          if (existingRole && membership) {
            if (membershipChanged) {
              await tx.hospitalMembership.update({
                where: { id: membership.id },
                data: {
                  emailAddressId,
                  status: 'active',
                  updatedAt: now,
                },
              });
            }
            if (membershipChanged || emailActivatedOrCreated) {
              await this.recordAudit(
                context,
                request,
                tx,
                AuditItemType.USER,
                userId,
                AuditAction.UPDATED,
                {
                  hospitalId,
                  old: {
                    membershipStatus: membership.status,
                    emailAddressId: membership.emailAddressId,
                  },
                  new: {
                    membershipStatus: 'active',
                    emailAddressId,
                  },
                },
                hospitalId,
              );
            }
            const notification = hospitalEmailChanged
              ? await this.notifications.profileChanged(tx, {
                  userId,
                  hospitalId,
                  fields: ['emailAtThisHospital'],
                })
              : null;
            return {
              response: { userId, hospitalId, role: 'hospital_admin' },
              notifications: [notification],
            };
          }
          const savedMembership = membership
            ? await tx.hospitalMembership.update({
                where: { id: membership.id },
                data: {
                  emailAddressId,
                  status: 'active',
                  updatedAt: now,
                },
              })
            : await tx.hospitalMembership.create({
                data: { userId, hospitalId, emailAddressId },
              });
          const revokedRole = await tx.membershipRole.findFirst({
            where: {
              membershipId: savedMembership.id,
              role: 'hospital_admin',
            },
          });
          if (revokedRole) {
            await tx.membershipRole.update({
              where: { id: revokedRole.id },
              data: {
                grantedBy: context.userId,
                grantedAt: now,
                revokedAt: null,
                revokedBy: null,
              },
            });
          } else {
            await tx.membershipRole.create({
              data: {
                membershipId: savedMembership.id,
                role: 'hospital_admin',
                grantedBy: context.userId,
              },
            });
          }
          await this.recordAudit(
            context,
            request,
            tx,
            AuditItemType.USER,
            userId,
            AuditAction.ROLE_ADDED,
            { role: 'hospital_admin', hospitalId },
            hospitalId,
          );
          const roleNotification = await this.notifications.roleChanged(tx, {
            userId,
            hospitalId,
            role: 'hospital_admin',
            action: 'added',
            actorId: context.userId,
            actorRole: context.role,
          });
          const profileNotification = hospitalEmailChanged
            ? await this.notifications.profileChanged(tx, {
                userId,
                hospitalId,
                fields: ['emailAtThisHospital'],
              })
            : null;
          return {
            response: { userId, hospitalId, role: 'hospital_admin' },
            notifications: [roleNotification, profileNotification],
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      await this.notifications.deliverMany(outcome.notifications);
      return outcome.response;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw conflict('IDENTIFIER_IN_USE', 'The email is already in use');
      }
      throw error;
    }
  }

  async removeHospitalAdmin(
    context: AuthContext,
    request: Request,
    userId: string,
    hospitalId: string,
  ) {
    const outcome = await this.prisma.$transaction(
      async (tx) => {
        const membership = await tx.hospitalMembership.findUnique({
          where: { userId_hospitalId: { userId, hospitalId } },
          include: {
            roles: {
              where: { role: 'hospital_admin', revokedAt: null },
              select: { id: true },
            },
          },
        });
        if (
          !membership ||
          membership.status !== 'active' ||
          !membership.roles.length
        ) {
          throw new NotFoundException();
        }
        const hospital = await tx.hospital.findUnique({
          where: { id: hospitalId },
          select: { status: true },
        });
        if (
          hospital?.status === 'active' &&
          (await this.activeHospitalAdminCount(tx, hospitalId)) <= 1
        ) {
          throw conflict(
            'LAST_HOSPITAL_ADMIN',
            'The last active hospital administrator cannot be removed',
          );
        }
        const now = new Date();
        await tx.membershipRole.updateMany({
          where: {
            membershipId: membership.id,
            role: 'hospital_admin',
            revokedAt: null,
          },
          data: { revokedAt: now, revokedBy: context.userId },
        });
        const activeRoleCount = await tx.membershipRole.count({
          where: { membershipId: membership.id, revokedAt: null },
        });
        if (activeRoleCount === 0) {
          await tx.hospitalMembership.update({
            where: { id: membership.id },
            data: { status: 'revoked', updatedAt: now },
          });
        }
        await this.recordAudit(
          context,
          request,
          tx,
          AuditItemType.USER,
          userId,
          AuditAction.ROLE_REMOVED,
          {
            role: 'hospital_admin',
            hospitalId,
            membershipEnded: activeRoleCount === 0,
          },
          hospitalId,
        );
        const notification = await this.notifications.roleChanged(tx, {
          userId,
          hospitalId,
          role: 'hospital_admin',
          action: 'removed',
          actorId: context.userId,
          actorRole: context.role,
        });
        return {
          response: {
            userId,
            hospitalId,
            role: 'hospital_admin',
            membershipEnded: activeRoleCount === 0,
          },
          notification,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.notifications.deliver(outcome.notification);
    return outcome.response;
  }

  async disableUser(context: AuthContext, request: Request, userId: string) {
    const outcome = await this.prisma.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: {
            id: true,
            status: true,
            emails: {
              select: { email: true },
            },
            systemAdminGrants: {
              where: { revokedAt: null },
              select: { id: true },
            },
            hospitalMemberships: {
              where: {
                status: 'active',
                hospital: { status: 'active' },
                roles: { some: { role: 'hospital_admin', revokedAt: null } },
              },
              select: { hospitalId: true },
            },
          },
        });
        if (!user || user.status !== 'active') throw new NotFoundException();
        if (user.systemAdminGrants.length) {
          const activeAdmins = await this.activeSystemAdminCount(tx);
          if (activeAdmins <= 1) {
            throw conflict(
              'LAST_SYSTEM_ADMIN',
              'The last active system administrator cannot be disabled',
            );
          }
        }
        for (const membership of user.hospitalMemberships) {
          if (
            (await this.activeHospitalAdminCount(tx, membership.hospitalId)) <=
            1
          ) {
            throw conflict(
              'LAST_HOSPITAL_ADMIN',
              'The last active hospital administrator cannot be disabled',
            );
          }
        }
        const notification = await this.notifications.accountStatusChanged(tx, {
          userId,
          disabled: true,
        });
        const now = new Date();
        await tx.user.update({
          where: { id: userId },
          data: {
            status: 'disabled',
            disabledAt: now,
            disabledBy: context.userId,
          },
        });
        await tx.userEmailAddress.updateMany({
          where: { userId },
          data: { isUserActive: false },
        });
        await tx.userSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'user_disabled' },
        });
        await this.recordAudit(
          context,
          request,
          tx,
          AuditItemType.USER,
          userId,
          AuditAction.UPDATED,
          { old: { status: 'active' }, new: { status: 'disabled' } },
        );
        return {
          response: { userId, status: 'disabled' },
          notification,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.notifications.deliver(outcome.notification);
    return outcome.response;
  }

  async enableUser(context: AuthContext, request: Request, userId: string) {
    try {
      const outcome = await this.prisma.$transaction(
        async (tx) => {
          const user = await tx.user.findUnique({
            where: { id: userId },
            select: {
              id: true,
              status: true,
              identityDocumentNumberHash: true,
              medicalLicenseNumber: true,
              emails: { select: { email: true } },
            },
          });
          if (!user || user.status !== 'disabled')
            throw new NotFoundException();
          await this.assertUserIdentifiersAvailable(tx, user);
          await tx.user.update({
            where: { id: userId },
            data: { status: 'active', disabledAt: null, disabledBy: null },
          });
          await tx.userEmailAddress.updateMany({
            where: { userId },
            data: { isUserActive: true },
          });
          await this.recordAudit(
            context,
            request,
            tx,
            AuditItemType.USER,
            userId,
            AuditAction.UPDATED,
            { old: { status: 'disabled' }, new: { status: 'active' } },
          );
          const notification = await this.notifications.accountStatusChanged(
            tx,
            { userId, disabled: false },
          );
          return {
            response: { userId, status: 'active' },
            notification,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      await this.notifications.deliver(outcome.notification);
      return outcome.response;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw conflict(
          'IDENTIFIER_IN_USE',
          'One or more identifiers are already in use',
        );
      }
      throw error;
    }
  }

  async listAuditLogs(query: ListAuditLogsDto) {
    const where = this.systemAuditLogWhere(query);
    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    const labels = await this.auditDisplayLabels(page);
    return {
      items: page.map((entry) => ({
        id: entry.id.toString(),
        occurredAt: entry.occurredAt,
        userId: entry.userId,
        actorName: entry.userId
          ? (labels.users.get(entry.userId) ?? null)
          : null,
        hospitalName: entry.hospitalId
          ? (labels.hospitals.get(entry.hospitalId) ?? null)
          : null,
        targetLabel: auditTargetLabel(entry, labels),
        role: entry.roleAtTime,
        hospitalId: entry.hospitalId,
        sessionId: entry.sessionId,
        action: entry.action,
        itemType: entry.itemType,
        itemId: entry.itemId,
        patientId: entry.patientId,
        ...(isPatientRecordAuditLog(entry) ? {} : { changes: entry.changes }),
        interface: entry.interface,
        device: entry.device,
        ipAddress: entry.ipAddress,
      })),
      nextCursor: hasMore ? (page.at(-1)?.id.toString() ?? null) : null,
    };
  }

  async exportAuditLogs(
    context: AuthContext,
    request: Request,
    query: ListAuditLogsDto,
  ): Promise<StreamableFile> {
    const where = this.systemAuditLogWhere(query);
    const latest = await this.prisma.auditLog.findFirst({
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    const highWaterId = latest?.id ?? 0n;
    const countWhere: Prisma.AuditLogWhereInput = {
      AND: [where, { id: { lte: highWaterId } }],
    };
    const rowCount = await this.prisma.auditLog.count({ where: countWhere });
    if (rowCount > this.auditExportMaxRows) {
      throw new PayloadTooLargeException(
        `Export matches more than ${this.auditExportMaxRows.toLocaleString()} rows. Please narrow the filters.`,
      );
    }

    await this.audit.record({
      ...buildAuditContext(context, request),
      action: AuditAction.EXPORT,
      itemType: AuditItemType.AUDIT_LOG,
      changes: {
        filters: this.auditExportFilters(query),
        rowCount,
      },
    });

    return new StreamableFile(
      createAuditCsvStream(
        streamAuditExportRows(this.prisma, where, highWaterId, true),
      ),
      {
        type: 'text/csv; charset=utf-8',
        disposition: `attachment; filename="audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    );
  }

  /**
   * Resolves display names for one page of audit rows in three batched
   * queries. Only users, hospitals and invitation emails are resolved;
   * patient-record targets are never labelled (BR-02).
   */
  private async auditDisplayLabels(
    rows: Array<{
      userId: string | null;
      hospitalId: string | null;
      itemType: string;
      itemId: string | null;
    }>,
  ): Promise<AuditDisplayLabels> {
    const userIds = new Set<string>();
    const hospitalIds = new Set<string>();
    const invitationIds = new Set<string>();
    for (const row of rows) {
      if (row.userId) userIds.add(row.userId);
      if (row.hospitalId) hospitalIds.add(row.hospitalId);
      if (!row.itemId || !UUID_PATTERN.test(row.itemId)) continue;
      if (row.itemType === AuditItemType.USER) userIds.add(row.itemId);
      if (row.itemType === AuditItemType.HOSPITAL) hospitalIds.add(row.itemId);
      if (row.itemType === AuditItemType.INVITATION) {
        invitationIds.add(row.itemId);
      }
    }
    const [users, hospitals, invitations] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: [...userIds] } },
        select: { id: true, title: true, firstName: true, lastName: true },
      }),
      this.prisma.hospital.findMany({
        where: { id: { in: [...hospitalIds] } },
        select: { id: true, nameEn: true },
      }),
      this.prisma.invitation.findMany({
        where: { id: { in: [...invitationIds] } },
        select: { id: true, email: true },
      }),
    ]);
    return {
      users: new Map(
        users.map((user) => [
          user.id,
          [user.title, user.firstName, user.lastName]
            .filter((part): part is string => Boolean(part?.trim()))
            .join(' '),
        ]),
      ),
      hospitals: new Map(hospitals.map((h) => [h.id, h.nameEn])),
      invitations: new Map(invitations.map((i) => [i.id, i.email])),
    };
  }

  private systemAuditLogWhere(
    query: ListAuditLogsDto,
  ): Prisma.AuditLogWhereInput {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (from && to && from > to) {
      throw new BadRequestException('"from" must not be later than "to"');
    }
    const id = query.cursor ? BigInt(query.cursor) : undefined;
    return {
      ...(query.hospitalId ? { hospitalId: query.hospitalId } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.role ? { roleAtTime: query.role } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(from || to
        ? {
            occurredAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
      ...(id !== undefined ? { id: { lt: id } } : {}),
    };
  }

  private auditExportFilters(query: ListAuditLogsDto) {
    return {
      from: query.from ?? null,
      to: query.to ?? null,
      hospitalId: query.hospitalId ?? null,
      userId: query.userId ?? null,
      role: query.role ?? null,
      action: query.action ?? null,
      cursor: query.cursor ?? null,
    };
  }

  private async hospitalCounts(client: DbClient, hospitalId: string) {
    const [hospitalAdmins, doctors, staff, patients, publishedConsent, users] =
      await Promise.all([
        client.hospitalMembership.count({
          where: {
            hospitalId,
            status: 'active',
            user: { status: 'active' },
            roles: { some: { role: 'hospital_admin', revokedAt: null } },
          },
        }),
        client.hospitalMembership.count({
          where: {
            hospitalId,
            status: 'active',
            user: { status: 'active' },
            roles: { some: { role: 'doctor', revokedAt: null } },
          },
        }),
        client.hospitalMembership.count({
          where: {
            hospitalId,
            status: 'active',
            user: { status: 'active' },
            roles: { some: { role: 'hospital_staff', revokedAt: null } },
          },
        }),
        client.patient.count({ where: { hospitalId, status: 'active' } }),
        client.consentStatementVersion.count({
          where: { hospitalId, status: 'published' },
        }),
        client.hospitalMembership.count({
          where: {
            hospitalId,
            status: 'active',
            user: { status: 'active' },
          },
        }),
      ]);
    return {
      hospitalAdmins,
      doctors,
      staff,
      patients,
      users,
      hasPublishedConsent: publishedConsent > 0,
    };
  }

  private async assertHospitalNameAvailable(
    client: DbClient,
    nameEn: string,
    excludeId?: string,
  ) {
    const existing = await client.hospital.findFirst({
      where: {
        nameEn: { equals: nameEn, mode: 'insensitive' },
        status: 'active',
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (existing) throw hospitalNameConflict();
  }

  private async activeSystemAdminCount(client: DbClient) {
    return client.systemAdminGrant.count({
      where: {
        revokedAt: null,
        email: { isUserActive: true },
        user: { status: 'active' },
      },
    });
  }

  private async activeHospitalAdminCount(client: DbClient, hospitalId: string) {
    return client.hospitalMembership.count({
      where: {
        hospitalId,
        status: 'active',
        hospital: { status: 'active' },
        user: { status: 'active' },
        roles: { some: { role: 'hospital_admin', revokedAt: null } },
      },
    });
  }

  private userSearchWhere(query: ListUsersDto): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = {
      ...(query.status ? { status: query.status } : {}),
    };
    const term = query.search?.trim();
    if (!term) return where;
    const identityHash = hashIdentityDocument(term, this.identityHashKey);
    where.OR = [
      { firstName: { contains: term, mode: 'insensitive' } },
      { lastName: { contains: term, mode: 'insensitive' } },
      {
        emails: {
          some: { email: { contains: term, mode: 'insensitive' } },
        },
      },
      { identityDocumentNumberHash: identityHash },
      { medicalLicenseNumber: { contains: term, mode: 'insensitive' } },
    ];
    return where;
  }

  private userResult(user: UserAdminView) {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      title: user.title,
      gender: user.gender,
      phoneNumber: user.phoneNumber,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      emails: user.emails.map(({ email, isUserActive }) => ({
        email,
        active: isUserActive,
      })),
      systemAdmin:
        user.status === 'active' &&
        user.systemAdminGrants.some(({ email }) => email.isUserActive),
      hospitals: user.hospitalMemberships.map((membership) => ({
        id: membership.hospital.id,
        name: membership.hospital.nameEn,
        status: membership.hospital.status,
        membershipStatus: membership.status,
        roles: membership.roles.map(({ role }) => role),
      })),
    };
  }

  private async ensureUserEmail(
    tx: Prisma.TransactionClient,
    userId: string,
    email: string,
  ) {
    const existing = await tx.userEmailAddress.findFirst({
      where: { userId, email },
      select: { id: true, isUserActive: true },
    });
    if (existing) {
      if (!existing.isUserActive) {
        await tx.userEmailAddress.update({
          where: { id: existing.id },
          data: { isUserActive: true },
        });
      }
      return existing.id;
    }
    const collision = await tx.userEmailAddress.findFirst({
      where: { email, isUserActive: true },
      select: { id: true },
    });
    if (collision) {
      throw conflict('IDENTIFIER_IN_USE', 'The email is already in use');
    }
    const created = await tx.userEmailAddress.create({
      data: { userId, email },
      select: { id: true },
    });
    return created.id;
  }

  private async assertUserIdentifiersAvailable(
    tx: Prisma.TransactionClient,
    user: {
      id: string;
      identityDocumentNumberHash: string | null;
      medicalLicenseNumber: string | null;
      emails: Array<{ email: string }>;
    },
  ) {
    const [email, identity, license] = await Promise.all([
      user.emails.length
        ? tx.userEmailAddress.findFirst({
            where: {
              email: { in: user.emails.map(({ email: value }) => value) },
              isUserActive: true,
              userId: { not: user.id },
              user: { status: 'active' },
            },
            select: { id: true },
          })
        : null,
      user.identityDocumentNumberHash
        ? tx.user.findFirst({
            where: {
              id: { not: user.id },
              status: 'active',
              identityDocumentNumberHash: user.identityDocumentNumberHash,
            },
            select: { id: true },
          })
        : null,
      user.medicalLicenseNumber
        ? tx.user.findFirst({
            where: {
              id: { not: user.id },
              status: 'active',
              medicalLicenseNumber: {
                equals: user.medicalLicenseNumber,
                mode: 'insensitive',
              },
            },
            select: { id: true },
          })
        : null,
    ]);
    if (email || identity || license) {
      throw conflict(
        'IDENTIFIER_IN_USE',
        'One or more identifiers are already in use',
      );
    }
  }

  private async recordAudit(
    context: AuthContext,
    request: Request,
    tx: Prisma.TransactionClient,
    itemType: AuditItemType,
    itemId: string,
    action: AuditAction,
    changes: Prisma.InputJsonValue,
    hospitalId: string | null = null,
  ) {
    const auditContext = buildAuditContext(context, request);
    const entry: AuditEntry = {
      ...auditContext,
      hospitalId,
      action,
      itemType,
      itemId,
      changes,
    };
    await this.audit.record(entry, tx);
  }
}

function requiredText(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new BadRequestException(`${field} must not be empty`);
  return trimmed;
}

function hospitalAuditValues(hospital: {
  nameEn: string;
  address: string;
  phoneNumber: string;
  status: string;
}) {
  return {
    nameEn: hospital.nameEn,
    address: hospital.address,
    phone: hospital.phoneNumber,
    status: hospital.status,
  };
}

function isUniqueConstraintError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function hospitalNameConflict() {
  return conflict(
    'HOSPITAL_NAME_IN_USE',
    'An active hospital already uses this name',
  );
}

function conflict(code: string, message: string) {
  return new ConflictException({ code, message });
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface AuditDisplayLabels {
  users: Map<string, string>;
  hospitals: Map<string, string>;
  invitations: Map<string, string>;
}

function auditTargetLabel(
  entry: { itemType: string; itemId: string | null },
  labels: AuditDisplayLabels,
): string | null {
  if (!entry.itemId) return null;
  switch (entry.itemType) {
    case AuditItemType.USER:
      return labels.users.get(entry.itemId) ?? null;
    case AuditItemType.HOSPITAL:
      return labels.hospitals.get(entry.itemId) ?? null;
    case AuditItemType.INVITATION:
      return labels.invitations.get(entry.itemId) ?? null;
    default:
      return null;
  }
}
