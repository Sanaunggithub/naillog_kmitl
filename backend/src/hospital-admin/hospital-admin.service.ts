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
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import {
  createAuditCsvStream,
  parseAuditExportMaxRows,
  streamAuditExportRows,
} from '../audit/audit-export';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { diffObjects } from '../audit/diff-objects';
import type { AuditEntry } from '../audit/audit.types';
import type { AuthContext } from '../auth/auth.types';
import { encryptIdentityDocument } from '../common/identity-encryption';
import { hashIdentityDocument } from '../common/identity-hash';
import {
  normalizeMedicalLicense,
  normalizePhone,
  validateIdentityDocument,
} from '../common/identity-validation';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ListHospitalAccessLogDto,
  ListHospitalAuditLogsDto,
  ListHospitalUsersDto,
  PublishConsentVersionDto,
  UpdateConsentTranslationsDto,
  UpdateHospitalUserDto,
} from './dto/hospital-admin.dto';

const HOSPITAL_ROLES = ['hospital_admin', 'hospital_staff', 'doctor'] as const;
type HospitalRole = (typeof HOSPITAL_ROLES)[number];
type DbClient = PrismaService | Prisma.TransactionClient;

const MEMBERSHIP_USER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  title: true,
  gender: true,
  phoneNumber: true,
  status: true,
  lastLoginAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class HospitalAdminService {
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

  async listUsers(hospitalId: string, query: ListHospitalUsersDto) {
    const term = query.search?.trim();
    const memberships = await this.prisma.hospitalMembership.findMany({
      where: {
        hospitalId,
        status: 'active',
        ...(query.status ? { user: { status: query.status } } : {}),
        ...(query.role
          ? {
              roles: {
                some: { role: query.role, revokedAt: null },
              },
            }
          : {}),
        ...(term ? { user: this.userSearch(hospitalId, term) } : {}),
      },
      include: {
        email: { select: { email: true } },
        user: { select: MEMBERSHIP_USER_SELECT },
        roles: {
          where: { revokedAt: null },
          select: { role: true },
          orderBy: { role: 'asc' },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: query.limit + 1,
    });
    const hasMore = memberships.length > query.limit;
    const page = memberships.slice(0, query.limit);
    return {
      items: page.map(({ user, email, roles, id }) => ({
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        title: user.title,
        email: email.email,
        roles: roles.map(({ role }) => role),
        status: user.status,
        lastLoginAt: user.lastLoginAt,
        cursorId: id,
      })),
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async getUser(hospitalId: string, userId: string) {
    const membership = await this.findMembership(hospitalId, userId);
    const otherHospitalMembershipCount =
      await this.prisma.hospitalMembership.count({
        where: { userId, hospitalId: { not: hospitalId } },
      });
    return {
      id: membership.user.id,
      firstName: membership.user.firstName,
      lastName: membership.user.lastName,
      title: membership.user.title,
      gender: membership.user.gender,
      phoneNumber: membership.user.phoneNumber,
      identityDocumentType: membership.user.identityDocumentType,
      status: membership.user.status,
      lastLoginAt: membership.user.lastLoginAt,
      emailAtThisHospital: membership.email.email,
      roles: membership.roles
        .filter(({ revokedAt }) => revokedAt === null)
        .map(({ role }) => role),
      otherHospitalMembershipCount,
    };
  }

  async updateUser(
    context: AuthContext,
    request: Request,
    hospitalId: string,
    userId: string,
    input: UpdateHospitalUserDto,
  ) {
    try {
      const outcome = await this.prisma.$transaction(
        async (tx) => {
          const membership = await this.findMembership(hospitalId, userId, tx);
          if (membership.user.status !== 'active') {
            throw conflict(
              'USER_NOT_ACTIVE',
              'Only active users can be edited',
            );
          }
          const current = membership.user;
          const before = auditUserSnapshot(current, membership.email.email);
          const data: Prisma.UserUpdateInput = {};

          if (input.firstName !== undefined) {
            data.firstName = requiredText(input.firstName, 'firstName');
          }
          if (input.lastName !== undefined) {
            data.lastName = requiredText(input.lastName, 'lastName');
          }
          if (input.title !== undefined)
            data.title = input.title?.trim() || null;
          if (input.gender !== undefined) data.gender = input.gender;
          if (input.phoneNumber !== undefined) {
            data.phoneNumber = normalizePhone(input.phoneNumber);
          }

          const identityUpdate =
            input.identityDocumentType !== undefined ||
            input.identityDocumentNumber !== undefined;
          let identityDocumentType = current.identityDocumentType;
          let identityDocumentNumberHash = current.identityDocumentNumberHash;
          let identityDocumentNumberEncrypted =
            current.identityDocumentNumberEncrypted;
          if (identityUpdate) {
            const requestedType =
              input.identityDocumentType === undefined
                ? current.identityDocumentType
                : input.identityDocumentType;
            const documentNumber = input.identityDocumentNumber;
            if (requestedType === null || requestedType === undefined) {
              if (documentNumber?.trim()) {
                throw new BadRequestException(
                  'Identity document type is required',
                );
              }
              identityDocumentType = null;
              identityDocumentNumberHash = null;
              identityDocumentNumberEncrypted = null;
            } else if (documentNumber !== undefined) {
              if (documentNumber === null || !documentNumber.trim()) {
                identityDocumentType = null;
                identityDocumentNumberHash = null;
                identityDocumentNumberEncrypted = null;
              } else {
                const normalized = documentNumber.trim().toUpperCase();
                validateIdentityDocument(requestedType, normalized);
                identityDocumentType = requestedType;
                identityDocumentNumberHash = hashIdentityDocument(
                  normalized,
                  this.identityHashKey,
                );
                identityDocumentNumberEncrypted = encryptIdentityDocument(
                  normalized,
                  this.identityHashKey,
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

          const activeRoles = membership.roles
            .filter(({ revokedAt }) => revokedAt === null)
            .map(({ role }) => role);
          let medicalLicenseNumber = current.medicalLicenseNumber;
          if (input.medicalLicenseNumber !== undefined) {
            if (
              input.medicalLicenseNumber === null ||
              !input.medicalLicenseNumber.trim()
            ) {
              medicalLicenseNumber = null;
            } else {
              if (!activeRoles.includes('doctor')) {
                throw new BadRequestException(
                  'Medical license is only valid for doctors',
                );
              }
              medicalLicenseNumber = normalizeMedicalLicense(
                input.medicalLicenseNumber,
              );
            }
            data.medicalLicenseNumber = medicalLicenseNumber;
          }

          await this.assertIdentifiersAvailable(
            tx,
            userId,
            input.emailAtThisHospital
              ? normalizeEmail(input.emailAtThisHospital)
              : null,
            identityUpdate ? identityDocumentNumberHash : undefined,
            input.medicalLicenseNumber !== undefined
              ? medicalLicenseNumber
              : undefined,
          );
          if (Object.keys(data).length) {
            await tx.user.update({
              where: { id: userId },
              data: { ...data, updatedAt: new Date() },
            });
          }

          let emailAtThisHospital = membership.email.email;
          if (input.emailAtThisHospital !== undefined) {
            const normalizedEmail = normalizeEmail(input.emailAtThisHospital);
            if (
              normalizedEmail.toLowerCase() !==
              emailAtThisHospital.toLowerCase()
            ) {
              const emailAddressId = await this.findOrCreateEmail(
                tx,
                userId,
                normalizedEmail,
              );
              await tx.hospitalMembership.update({
                where: { id: membership.id },
                data: { emailAddressId, updatedAt: new Date() },
              });
              emailAtThisHospital = normalizedEmail;
            }
          }

          const after = auditUserSnapshot(
            {
              ...current,
              firstName:
                typeof data.firstName === 'string'
                  ? data.firstName
                  : current.firstName,
              lastName:
                typeof data.lastName === 'string'
                  ? data.lastName
                  : current.lastName,
              title:
                input.title === undefined
                  ? current.title
                  : input.title?.trim() || null,
              gender:
                input.gender === undefined ? current.gender : input.gender,
              phoneNumber:
                input.phoneNumber === undefined
                  ? current.phoneNumber
                  : normalizePhone(input.phoneNumber),
              identityDocumentType: identityUpdate
                ? identityDocumentType
                : current.identityDocumentType,
              identityDocumentNumberHash: identityUpdate
                ? identityDocumentNumberHash
                : current.identityDocumentNumberHash,
              medicalLicenseNumber:
                input.medicalLicenseNumber === undefined
                  ? current.medicalLicenseNumber
                  : medicalLicenseNumber,
            },
            emailAtThisHospital,
          );
          const changes = diffObjects(before, after, {
            redact: ['identityDocumentNumberHash', 'medicalLicenseNumber'],
          });
          if (Object.keys(changes).length) {
            await this.audit.record(
              {
                ...buildAuditContext(context, request),
                action: AuditAction.UPDATED,
                itemType: AuditItemType.USER,
                itemId: userId,
                changes,
              },
              tx,
            );
          }
          const notification = await this.notifications.profileChanged(tx, {
            userId,
            hospitalId,
            fields: Object.keys(changes).map((field) =>
              field === 'identityDocumentNumberHash'
                ? 'identityDocumentNumber'
                : field,
            ),
          });
          return {
            response: await this.getUserFromTransaction(tx, hospitalId, userId),
            notification,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      await this.notifications.deliver(outcome.notification);
      return outcome.response;
    } catch (error) {
      if (isUniqueConstraintError(error)) throw duplicateIdentifier();
      throw error;
    }
  }

  async addRole(
    context: AuthContext,
    request: Request,
    hospitalId: string,
    userId: string,
    rawRole: string,
  ) {
    const role = requireHospitalRole(rawRole);
    const outcome = await this.prisma.$transaction(async (tx) => {
      const membership = await this.findMembership(
        hospitalId,
        userId,
        tx,
        true,
      );
      if (membership.user.status !== 'active') {
        throw conflict(
          'USER_NOT_ACTIVE',
          'Only active users can receive roles',
        );
      }
      const existing = membership.roles.find(
        (membershipRole) => membershipRole.role === role,
      );
      if (existing?.revokedAt === null && membership.status === 'active') {
        return { response: { userId, hospitalId, role }, notification: null };
      }
      const now = new Date();
      await tx.hospitalMembership.update({
        where: { id: membership.id },
        data: { status: 'active', updatedAt: now },
      });
      if (existing) {
        await tx.membershipRole.update({
          where: { id: existing.id },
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
            membershipId: membership.id,
            role,
            grantedBy: context.userId,
          },
        });
      }
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.ROLE_ADDED,
          itemType: AuditItemType.USER,
          itemId: userId,
          changes: diffObjects(
            {
              roles: membership.roles
                .filter(({ revokedAt }) => !revokedAt)
                .map(({ role: value }) => value),
            },
            {
              roles: [
                ...membership.roles
                  .filter(({ revokedAt }) => !revokedAt)
                  .map(({ role: value }) => value),
                role,
              ],
            },
          ),
        },
        tx,
      );
      const notification = await this.notifications.roleChanged(tx, {
        userId,
        hospitalId,
        role,
        action: 'added',
        actorId: context.userId,
        actorRole: context.role,
      });
      return {
        response: { userId, hospitalId, role },
        notification,
      };
    });
    await this.notifications.deliver(outcome.notification);
    return outcome.response;
  }

  async removeRole(
    context: AuthContext,
    request: Request,
    hospitalId: string,
    userId: string,
    rawRole: string,
    confirm: boolean,
  ) {
    const role = requireHospitalRole(rawRole);
    if (userId === context.userId && role === 'hospital_admin') {
      throw conflict(
        'CANNOT_REMOVE_OWN_ADMIN',
        'You cannot remove your own hospital administrator role',
      );
    }
    const outcome = await this.prisma.$transaction(async (tx) => {
      const membership = await this.findMembership(hospitalId, userId, tx);
      const activeRoles = membership.roles.filter(
        ({ revokedAt }) => revokedAt === null,
      );
      const roleToRemove = activeRoles.find(
        (membershipRole) => membershipRole.role === role,
      );
      if (!roleToRemove) throw new NotFoundException();

      if (
        role === 'hospital_admin' &&
        (await this.activeHospitalAdminCount(tx, hospitalId)) <= 1
      ) {
        throw conflict(
          'LAST_HOSPITAL_ADMIN',
          'The last active hospital administrator cannot be removed',
        );
      }
      const endsMembership = activeRoles.length === 1;
      if (endsMembership && !confirm) {
        throw conflict(
          'ROLE_REMOVAL_CONFIRMATION_REQUIRED',
          'Confirm ending this user’s hospital membership',
        );
      }
      const now = new Date();
      await tx.membershipRole.update({
        where: { id: roleToRemove.id },
        data: { revokedAt: now, revokedBy: context.userId },
      });
      if (endsMembership) {
        await tx.hospitalMembership.update({
          where: { id: membership.id },
          data: { status: 'revoked', updatedAt: now },
        });
      }
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.ROLE_REMOVED,
          itemType: AuditItemType.USER,
          itemId: userId,
          changes: diffObjects(
            {
              roles: activeRoles.map(({ role: value }) => value),
              membershipStatus: membership.status,
            },
            {
              roles: activeRoles
                .filter(({ role: value }) => value !== role)
                .map(({ role: value }) => value),
              membershipStatus: endsMembership ? 'revoked' : membership.status,
            },
          ),
        },
        tx,
      );
      const notification = await this.notifications.roleChanged(tx, {
        userId,
        hospitalId,
        role,
        action: 'removed',
        actorId: context.userId,
        actorRole: context.role,
      });
      return {
        response: { userId, hospitalId, role, membershipEnded: endsMembership },
        notification,
      };
    });
    await this.notifications.deliver(outcome.notification);
    return outcome.response;
  }

  async listConsentVersions(hospitalId: string) {
    const versions = await this.prisma.consentStatementVersion.findMany({
      where: { hospitalId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        translations: {
          where: { languageCode: { in: ['th', 'en'] } },
          select: { languageCode: true, statementText: true },
        },
      },
    });
    return Promise.all(
      versions.map(async (version) => ({
        id: version.id,
        version: version.versionNumber,
        status: version.status,
        effectiveAt: version.effectiveAt,
        createdAt: version.createdAt,
        publishedAt: version.publishedAt,
        signedPatientCount: await this.signedPatientCount(
          version.id,
          hospitalId,
        ),
        translations: toTranslationMap(version.translations),
      })),
    );
  }

  async getConsentVersion(hospitalId: string, id: string) {
    const version = await this.findConsentVersion(hospitalId, id);
    return consentVersionOutput(version);
  }

  async createConsentVersion(
    context: AuthContext,
    request: Request,
    hospitalId: string,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const versions = await tx.consentStatementVersion.findMany({
          where: { hospitalId },
          select: { versionNumber: true },
        });
        const versionNumber = nextVersionNumber(
          versions.map(({ versionNumber }) => versionNumber),
        );
        const latestPublished = await tx.consentStatementVersion.findFirst({
          where: { hospitalId, status: 'published' },
          orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
          include: {
            translations: {
              where: { languageCode: { in: ['th', 'en'] } },
              select: { languageCode: true, statementText: true },
            },
          },
        });
        const version = await tx.consentStatementVersion.create({
          data: {
            hospitalId,
            versionNumber,
            status: 'draft',
            authoredBy: context.userId,
            translations: latestPublished
              ? {
                  create: latestPublished.translations.map((translation) => ({
                    languageCode: translation.languageCode,
                    statementText: translation.statementText,
                  })),
                }
              : undefined,
          },
          include: { translations: true },
        });
        await this.recordConsentAudit(
          context,
          request,
          tx,
          version.id,
          AuditAction.CREATED,
          {},
          { versionNumber, status: 'draft' },
        );
        return consentVersionOutput(version);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async updateConsentTranslations(
    context: AuthContext,
    request: Request,
    hospitalId: string,
    id: string,
    input: UpdateConsentTranslationsDto,
  ) {
    if (input.th === undefined && input.en === undefined) {
      throw new BadRequestException('Provide at least one translation');
    }
    return this.prisma.$transaction(async (tx) => {
      const version = await this.findConsentVersion(hospitalId, id, tx);
      if (version.status !== 'draft') throw consentImmutable();
      const before = toTranslationMap(version.translations);
      for (const [languageCode, statementText] of [
        ['th', input.th],
        ['en', input.en],
      ] as const) {
        if (statementText === undefined) continue;
        const existing = version.translations.find(
          (translation) => translation.languageCode === languageCode,
        );
        if (existing) {
          await tx.consentStatementTranslation.update({
            where: { id: existing.id },
            data: { statementText },
          });
        } else {
          await tx.consentStatementTranslation.create({
            data: {
              consentStatementVersionId: id,
              languageCode,
              statementText,
            },
          });
        }
      }
      const translations = await tx.consentStatementTranslation.findMany({
        where: {
          consentStatementVersionId: id,
          languageCode: { in: ['th', 'en'] },
        },
        select: { languageCode: true, statementText: true },
      });
      await this.recordConsentAudit(
        context,
        request,
        tx,
        id,
        AuditAction.UPDATED,
        before,
        toTranslationMap(translations),
      );
      return {
        ...consentVersionOutput({ ...version, translations }),
      };
    });
  }

  async publishConsentVersion(
    context: AuthContext,
    request: Request,
    hospitalId: string,
    id: string,
    input: PublishConsentVersionDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const version = await this.findConsentVersion(hospitalId, id, tx);
        if (version.status !== 'draft') throw consentImmutable();
        const translations = toTranslationMap(version.translations);
        if (!translations.th?.trim() || !translations.en?.trim()) {
          throw conflict(
            'CONSENT_TRANSLATIONS_REQUIRED',
            'Both Thai and English translations must be non-empty before publishing',
          );
        }
        const currentPublished = await tx.consentStatementVersion.findFirst({
          where: { hospitalId, status: 'published' },
        });
        const now = new Date();
        if (currentPublished) {
          await tx.consentStatementVersion.update({
            where: { id: currentPublished.id },
            data: { status: 'superseded', supersededAt: now },
          });
          await this.recordConsentAudit(
            context,
            request,
            tx,
            currentPublished.id,
            AuditAction.UPDATED,
            { status: 'published', supersededAt: null },
            { status: 'superseded', supersededAt: now },
          );
        }
        const published = await tx.consentStatementVersion.update({
          where: { id },
          data: {
            status: 'published',
            effectiveAt: new Date(input.effectiveAt),
            publishedAt: now,
            publishedBy: context.userId,
          },
          include: { translations: true },
        });
        await this.recordConsentAudit(
          context,
          request,
          tx,
          id,
          AuditAction.UPDATED,
          { status: 'draft', effectiveAt: version.effectiveAt },
          { status: 'published', effectiveAt: published.effectiveAt },
        );
        return consentVersionOutput(published);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  async getOutdatedPatients(hospitalId: string, id: string) {
    const reference = await this.findConsentVersion(hospitalId, id);
    if (reference.status !== 'published') {
      throw conflict(
        'CONSENT_VERSION_NOT_PUBLISHED',
        'Outdated patients are calculated against a published version',
      );
    }
    const patients = await this.prisma.patient.findMany({
      where: {
        hospitalId,
        status: 'active',
        deletedAt: null,
        consents: { some: { status: 'valid' } },
      },
      select: {
        id: true,
        patientHn: true,
        firstName: true,
        lastName: true,
        consents: {
          where: { status: 'valid' },
          orderBy: [{ consentedAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: {
            consentedAt: true,
            version: {
              select: {
                id: true,
                versionNumber: true,
                publishedAt: true,
                status: true,
              },
            },
          },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
    });
    const referencePublishedAt = reference.publishedAt;
    return patients.flatMap((patient) => {
      const latestConsent = patient.consents[0];
      if (
        !latestConsent ||
        !latestConsent.version.publishedAt ||
        !referencePublishedAt ||
        latestConsent.version.publishedAt >= referencePublishedAt
      ) {
        return [];
      }
      return [
        {
          id: patient.id,
          patientHn: patient.patientHn,
          firstName: patient.firstName,
          lastName: patient.lastName,
          consentVersion: latestConsent.version.versionNumber,
          consentedAt: latestConsent.consentedAt,
        },
      ];
    });
  }

  async getHospital(hospitalId: string) {
    const hospital = await this.prisma.hospital.findFirst({
      where: { id: hospitalId, status: 'active', deletedAt: null },
      select: {
        nameEn: true,
        address: true,
        phoneNumber: true,
      },
    });
    if (!hospital) throw new NotFoundException();
    const published = await this.prisma.consentStatementVersion.findFirst({
      where: { hospitalId, status: 'published' },
      select: { versionNumber: true, effectiveAt: true },
    });
    return {
      name: hospital.nameEn,
      address: hospital.address,
      phone: hospital.phoneNumber,
      consent: published
        ? {
            status: 'published',
            version: published.versionNumber,
            effectiveAt: published.effectiveAt,
          }
        : { status: 'missing', version: null, effectiveAt: null },
      warningNoPublishedConsent: published === null,
    };
  }

  async listAuditLogs(hospitalId: string, query: ListHospitalAuditLogsDto) {
    const where = this.hospitalAuditLogWhere(hospitalId, query);
    const entries = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const hasMore = entries.length > query.limit;
    const page = entries.slice(0, query.limit);
    const labels = await this.auditDisplayLabels(hospitalId, page);
    return {
      items: page.map((entry) => ({
        id: entry.id.toString(),
        occurredAt: entry.occurredAt,
        userId: entry.userId,
        role: entry.roleAtTime,
        hospitalId: entry.hospitalId,
        sessionId: entry.sessionId,
        action: entry.action,
        itemType: entry.itemType,
        itemId: entry.itemId,
        patientId: entry.patientId,
        changes: entry.changes,
        interface: entry.interface,
        device: entry.device,
        ipAddress: entry.ipAddress,
        actorName: entry.userId
          ? (labels.users.get(entry.userId) ?? null)
          : null,
        targetLabel: auditTargetLabel(entry, hospitalId, labels),
        patientLabel: entry.patientId
          ? (labels.patients.get(entry.patientId) ?? null)
          : null,
      })),
      nextCursor: hasMore ? (page.at(-1)?.id.toString() ?? null) : null,
    };
  }

  /**
   * Resolves display names for one page of audit rows in batched queries.
   * Invitations and patients are looked up only inside the current hospital,
   * so another hospital's records are never named here (BR-02). User names
   * are global profile fields; emails are not returned (BR-04).
   */
  private async auditDisplayLabels(
    hospitalId: string,
    rows: Array<{
      userId: string | null;
      itemType: string;
      itemId: string | null;
      patientId: string | null;
    }>,
  ): Promise<HospitalAuditDisplayLabels> {
    const userIds = new Set<string>();
    const invitationIds = new Set<string>();
    const patientIds = new Set<string>();
    let includesHospital = false;
    for (const row of rows) {
      if (row.userId) userIds.add(row.userId);
      if (row.patientId && UUID_PATTERN.test(row.patientId)) {
        patientIds.add(row.patientId);
      }
      if (!row.itemId || !UUID_PATTERN.test(row.itemId)) continue;
      if (row.itemType === AuditItemType.USER) userIds.add(row.itemId);
      if (row.itemType === AuditItemType.INVITATION) {
        invitationIds.add(row.itemId);
      }
      if (row.itemType === AuditItemType.PATIENT) patientIds.add(row.itemId);
      if (
        row.itemType === AuditItemType.HOSPITAL &&
        row.itemId === hospitalId
      ) {
        includesHospital = true;
      }
    }
    const [users, invitations, patients, hospital] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: [...userIds] } },
        select: { id: true, title: true, firstName: true, lastName: true },
      }),
      this.prisma.invitation.findMany({
        where: { id: { in: [...invitationIds] }, hospitalId },
        select: { id: true, email: true },
      }),
      this.prisma.patient.findMany({
        where: { id: { in: [...patientIds] }, hospitalId },
        select: { id: true, firstName: true, lastName: true, patientHn: true },
      }),
      includesHospital
        ? this.prisma.hospital.findUnique({
            where: { id: hospitalId },
            select: { nameEn: true },
          })
        : null,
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
      invitations: new Map(invitations.map((item) => [item.id, item.email])),
      patients: new Map(
        patients.map((patient) => [
          patient.id,
          `${patient.firstName} ${patient.lastName} · HN ${patient.patientHn}`,
        ]),
      ),
      hospitalName: hospital?.nameEn ?? null,
    };
  }

  async exportAuditLogs(
    context: AuthContext,
    request: Request,
    hospitalId: string,
    query: ListHospitalAuditLogsDto,
  ): Promise<StreamableFile> {
    const where = this.hospitalAuditLogWhere(hospitalId, query);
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
      hospitalId,
      action: AuditAction.EXPORT,
      itemType: AuditItemType.AUDIT_LOG,
      changes: {
        filters: this.auditExportFilters(query),
        rowCount,
      },
    });

    return new StreamableFile(
      createAuditCsvStream(
        streamAuditExportRows(this.prisma, where, highWaterId, false),
      ),
      {
        type: 'text/csv; charset=utf-8',
        disposition: `attachment; filename="audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    );
  }

  private hospitalAuditLogWhere(
    hospitalId: string,
    query: ListHospitalAuditLogsDto,
  ): Prisma.AuditLogWhereInput {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (from && to && from > to) {
      throw new BadRequestException('"from" must not be later than "to"');
    }
    const cursor = query.cursor ? BigInt(query.cursor) : undefined;
    return {
      hospitalId,
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(from || to
        ? {
            occurredAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
      ...(cursor !== undefined ? { id: { lt: cursor } } : {}),
    };
  }

  private auditExportFilters(query: ListHospitalAuditLogsDto) {
    return {
      from: query.from ?? null,
      to: query.to ?? null,
      userId: query.userId ?? null,
      action: query.action ?? null,
      patientId: query.patientId ?? null,
      cursor: query.cursor ?? null,
    };
  }

  async listAccessLog(hospitalId: string, query: ListHospitalAccessLogDto) {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (from && to && from > to) {
      throw new BadRequestException('"from" must not be later than "to"');
    }

    const actions = ['VIEW', 'PRINT', 'EXPORT'];
    const cursorId = query.cursor ? BigInt(query.cursor) : undefined;
    let cursorDate: Date | undefined;
    if (cursorId !== undefined) {
      const cursorEntry = await this.prisma.auditLog.findFirst({
        where: {
          id: cursorId,
          hospitalId,
          action: { in: actions },
        },
        select: { occurredAt: true },
      });
      if (!cursorEntry) return { items: [], nextCursor: null };
      cursorDate = cursorEntry.occurredAt;
    }

    const cursorFilter: Prisma.AuditLogWhereInput = cursorDate
      ? {
          OR: [
            { occurredAt: { lt: cursorDate } },
            { occurredAt: cursorDate, id: { lt: cursorId! } },
          ],
        }
      : {};
    const entries = await this.prisma.auditLog.findMany({
      where: {
        hospitalId,
        action: query.action ? query.action : { in: actions },
        ...(query.userId ? { userId: query.userId } : {}),
        ...(query.patientId ? { patientId: query.patientId } : {}),
        ...(from || to
          ? {
              occurredAt: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
        ...cursorFilter,
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      select: {
        id: true,
        userId: true,
        roleAtTime: true,
        patientId: true,
        action: true,
        occurredAt: true,
        ipAddress: true,
      },
    });

    const hasMore = entries.length > query.limit;
    const page = entries.slice(0, query.limit);
    const userIds = [
      ...new Set(page.flatMap((entry) => (entry.userId ? [entry.userId] : []))),
    ];
    const patientIds = [
      ...new Set(
        page.flatMap((entry) => (entry.patientId ? [entry.patientId] : [])),
      ),
    ];
    const usersById = new Map<
      string,
      { firstName: string; lastName: string }
    >();
    if (userIds.length) {
      const users = await this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, firstName: true, lastName: true },
      });
      users.forEach((user) => usersById.set(user.id, user));
    }

    const patientsById = new Map<
      string,
      { firstName: string; lastName: string; patientHn: string }
    >();
    if (patientIds.length) {
      const patients = await this.prisma.patient.findMany({
        where: { hospitalId, id: { in: patientIds } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          patientHn: true,
        },
      });
      patients.forEach((patient) => patientsById.set(patient.id, patient));
    }

    return {
      items: page.map((entry) => {
        const user = entry.userId ? usersById.get(entry.userId) : undefined;
        const patient = entry.patientId
          ? patientsById.get(entry.patientId)
          : undefined;
        return {
          id: entry.id.toString(),
          userId: entry.userId,
          userName: user ? `${user.firstName} ${user.lastName}` : null,
          role: entry.roleAtTime,
          patientId: entry.patientId,
          patientName: patient
            ? `${patient.firstName} ${patient.lastName}`
            : null,
          patientHn: patient?.patientHn ?? null,
          action: entry.action,
          occurredAt: entry.occurredAt,
          ipAddress: entry.ipAddress,
        };
      }),
      nextCursor: hasMore ? (page.at(-1)?.id.toString() ?? null) : null,
    };
  }

  private userSearch(hospitalId: string, term: string): Prisma.UserWhereInput {
    const identityHash = hashIdentityDocument(term, this.identityHashKey);
    return {
      OR: [
        { firstName: { contains: term, mode: 'insensitive' } },
        { lastName: { contains: term, mode: 'insensitive' } },
        {
          hospitalMemberships: {
            some: {
              hospitalId,
              status: 'active',
              email: {
                email: { contains: term, mode: 'insensitive' },
              },
            },
          },
        },
        { identityDocumentNumberHash: identityHash },
        { medicalLicenseNumber: { contains: term, mode: 'insensitive' } },
      ],
    };
  }

  private async findMembership(
    hospitalId: string,
    userId: string,
    client: DbClient = this.prisma,
    includeInactive = false,
  ) {
    const membership = await client.hospitalMembership.findFirst({
      where: {
        userId,
        hospitalId,
        ...(includeInactive ? {} : { status: 'active' }),
        hospital: { status: 'active', deletedAt: null },
      },
      include: {
        user: {
          select: {
            ...MEMBERSHIP_USER_SELECT,
            identityDocumentType: true,
            identityDocumentNumberHash: true,
            identityDocumentNumberEncrypted: true,
            medicalLicenseNumber: true,
          },
        },
        email: { select: { email: true } },
        roles: {
          select: { id: true, role: true, revokedAt: true },
        },
      },
    });
    if (!membership) throw new NotFoundException();
    return membership;
  }

  private async getUserFromTransaction(
    tx: Prisma.TransactionClient,
    hospitalId: string,
    userId: string,
  ) {
    const membership = await this.findMembership(hospitalId, userId, tx);
    const otherHospitalMembershipCount = await tx.hospitalMembership.count({
      where: { userId, hospitalId: { not: hospitalId } },
    });
    return {
      id: membership.user.id,
      firstName: membership.user.firstName,
      lastName: membership.user.lastName,
      title: membership.user.title,
      gender: membership.user.gender,
      phoneNumber: membership.user.phoneNumber,
      identityDocumentType: membership.user.identityDocumentType,
      status: membership.user.status,
      lastLoginAt: membership.user.lastLoginAt,
      emailAtThisHospital: membership.email.email,
      roles: membership.roles
        .filter(({ revokedAt }) => revokedAt === null)
        .map(({ role }) => role),
      otherHospitalMembershipCount,
    };
  }

  private async findOrCreateEmail(
    tx: Prisma.TransactionClient,
    userId: string,
    email: string,
  ) {
    const existing = await tx.userEmailAddress.findFirst({
      where: { userId, email },
      select: { id: true },
    });
    if (existing) return existing.id;
    const collision = await tx.userEmailAddress.findFirst({
      where: { email, isUserActive: true },
      select: { id: true },
    });
    if (collision) throw duplicateIdentifier();
    return (
      await tx.userEmailAddress.create({
        data: { userId, email },
        select: { id: true },
      })
    ).id;
  }

  private async assertIdentifiersAvailable(
    tx: Prisma.TransactionClient,
    userId: string,
    email: string | null,
    identityHash: string | null | undefined,
    license: string | null | undefined,
  ) {
    const [existingEmail, existingIdentity, existingLicense] =
      await Promise.all([
        email
          ? tx.userEmailAddress.findFirst({
              where: {
                email,
                isUserActive: true,
                user: { status: 'active', id: { not: userId } },
              },
              select: { id: true },
            })
          : null,
        identityHash
          ? tx.user.findFirst({
              where: {
                id: { not: userId },
                status: 'active',
                identityDocumentNumberHash: identityHash,
              },
              select: { id: true },
            })
          : null,
        license
          ? tx.user.findFirst({
              where: {
                id: { not: userId },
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

  private async activeHospitalAdminCount(
    tx: Prisma.TransactionClient,
    hospitalId: string,
  ) {
    return tx.hospitalMembership.count({
      where: {
        hospitalId,
        status: 'active',
        hospital: { status: 'active', deletedAt: null },
        user: { status: 'active' },
        roles: {
          some: { role: 'hospital_admin', revokedAt: null },
        },
      },
    });
  }

  private async findConsentVersion(
    hospitalId: string,
    id: string,
    client: DbClient = this.prisma,
  ) {
    const version = await client.consentStatementVersion.findFirst({
      where: { id, hospitalId },
      include: {
        translations: {
          where: { languageCode: { in: ['th', 'en'] } },
          select: {
            id: true,
            languageCode: true,
            statementText: true,
          },
          orderBy: { languageCode: 'asc' },
        },
      },
    });
    if (!version) throw new NotFoundException();
    return version;
  }

  private async signedPatientCount(versionId: string, hospitalId: string) {
    const patientIds = await this.prisma.patientConsent.findMany({
      where: { consentStatementVersionId: versionId, hospitalId },
      distinct: ['patientId'],
      select: { patientId: true },
    });
    return patientIds.length;
  }

  private async recordConsentAudit(
    context: AuthContext,
    request: Request,
    tx: Prisma.TransactionClient,
    versionId: string,
    action: AuditAction,
    before: Record<string, unknown>,
    after: Record<string, unknown>,
  ) {
    const entry: AuditEntry = {
      ...buildAuditContext(context, request),
      action,
      itemType: AuditItemType.CONSENT,
      itemId: versionId,
      changes: diffObjects(before, after, {
        redact: ['statementText'],
      }),
    };
    await this.audit.record(entry, tx);
  }
}

function requireHospitalRole(value: string): HospitalRole {
  if (!HOSPITAL_ROLES.includes(value as HospitalRole)) {
    throw new NotFoundException();
  }
  return value as HospitalRole;
}

function requiredText(value: string, field: string) {
  const normalized = value.trim();
  if (!normalized) throw new BadRequestException(`${field} must not be empty`);
  return normalized;
}

function normalizeEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (!email) throw new BadRequestException('Email must not be empty');
  return email;
}

function auditUserSnapshot(
  user: {
    firstName: string;
    lastName: string;
    title: string | null;
    gender: string | null;
    phoneNumber: string | null;
    identityDocumentType: string | null;
    identityDocumentNumberHash: string | null;
    medicalLicenseNumber: string | null;
  },
  email: string,
) {
  return {
    firstName: user.firstName,
    lastName: user.lastName,
    title: user.title,
    gender: user.gender,
    phoneNumber: user.phoneNumber,
    identityDocumentType: user.identityDocumentType,
    identityDocumentNumberHash: user.identityDocumentNumberHash,
    medicalLicenseNumber: user.medicalLicenseNumber,
    emailAtThisHospital: email,
  };
}

function toTranslationMap(
  translations: Array<{ languageCode: string; statementText: string }>,
) {
  return Object.fromEntries(
    translations.map(({ languageCode, statementText }) => [
      languageCode,
      statementText,
    ]),
  ) as Record<string, string>;
}

function consentVersionOutput(version: {
  id: string;
  versionNumber: string;
  status: string;
  effectiveAt: Date | null;
  createdAt: Date;
  publishedAt: Date | null;
  translations: Array<{ languageCode: string; statementText: string }>;
}) {
  return {
    id: version.id,
    version: version.versionNumber,
    status: version.status,
    effectiveAt: version.effectiveAt,
    createdAt: version.createdAt,
    publishedAt: version.publishedAt,
    translations: toTranslationMap(version.translations),
  };
}

function nextVersionNumber(versionNumbers: string[]) {
  let max = 0;
  for (const versionNumber of versionNumbers) {
    if (!/^\d+$/.test(versionNumber)) continue;
    const parsed = Number(versionNumber);
    if (Number.isSafeInteger(parsed)) max = Math.max(max, parsed);
  }
  let next = max + 1;
  while (versionNumbers.includes(String(next))) next += 1;
  return String(next);
}

function consentImmutable() {
  return conflict(
    'CONSENT_VERSION_IMMUTABLE',
    'Published and superseded consent versions cannot be changed',
  );
}

function duplicateIdentifier() {
  return conflict(
    'DUPLICATE_IDENTIFIER',
    'One or more identifiers are already in use',
  );
}

function conflict(code: string, message: string) {
  return new ConflictException({ code, message });
}

function isUniqueConstraintError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface HospitalAuditDisplayLabels {
  users: Map<string, string>;
  invitations: Map<string, string>;
  patients: Map<string, string>;
  hospitalName: string | null;
}

function auditTargetLabel(
  entry: { itemType: string; itemId: string | null },
  hospitalId: string,
  labels: HospitalAuditDisplayLabels,
): string | null {
  if (!entry.itemId) return null;
  switch (entry.itemType) {
    case AuditItemType.USER:
      return labels.users.get(entry.itemId) ?? null;
    case AuditItemType.INVITATION:
      return labels.invitations.get(entry.itemId) ?? null;
    case AuditItemType.PATIENT:
      return labels.patients.get(entry.itemId) ?? null;
    case AuditItemType.HOSPITAL:
      return entry.itemId === hospitalId ? labels.hospitalName : null;
    default:
      return null;
  }
}
