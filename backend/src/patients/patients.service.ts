import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import type { AuthContext } from '../auth/auth.types';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { diffObjects } from '../audit/diff-objects';
import { ConsentService } from '../consent/consent.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePatientDto } from './dto/create-patient.dto';
import type { RecordPatientExportDto } from './dto/record-patient-export.dto';
import type { ListPatientsDto } from './dto/list-patients.dto';
import type { UpdatePatientDto } from './dto/update-patient.dto';
import { PatientProfileService } from './patient-profile.service';
import { lockAutoHn, nextAutoHn } from './patient-hn';
import { photoExtension, photoFileName } from '../media/photo-file-name';

type PatientSort = NonNullable<ListPatientsDto['sort']>;

interface PatientListRow {
  id: string;
  firstName: string;
  lastName: string;
  patientHn: string;
  createdAt: Date;
  lastVisit: Date | null;
  consentStatus: string;
  hidden: boolean;
  tags: Array<{ id: string; name: string; color: string }>;
}

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly consent: ConsentService,
    private readonly profile: PatientProfileService,
  ) {}

  async create(
    context: AuthContext,
    request: Request,
    input: CreatePatientDto,
  ) {
    const hospitalId = requireHospital(context);
    if (!input.consent && context.role !== 'hospital_admin') {
      throw new BadRequestException('Patient consent is required');
    }
    validateDateOfBirth(input.dateOfBirth);
    const patientData = toPatientData(input);
    const autoHn = !patientData.patientHn;
    let signatureFileKey: string | null = null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.requirePublishedConsent(tx, hospitalId);
        if (autoHn) {
          await lockAutoHn(tx, hospitalId);
          patientData.patientHn = await nextAutoHn(tx, hospitalId);
        }
        await this.assertHnAvailable(tx, hospitalId, patientData.patientHn);

        const duplicates = await tx.patient.findMany({
          where: {
            hospitalId,
            status: 'active',
            deletedAt: null,
            firstName: { equals: patientData.firstName, mode: 'insensitive' },
            lastName: { equals: patientData.lastName, mode: 'insensitive' },
            dateOfBirth: patientData.dateOfBirth ?? null,
          },
          select: {
            id: true,
            patientHn: true,
            firstName: true,
            lastName: true,
            dateOfBirth: true,
          },
          orderBy: { id: 'asc' },
        });
        if (duplicates.length && !input.confirmDuplicate) {
          throw new ConflictException({
            code: 'POSSIBLE_DUPLICATE',
            message: 'A patient with the same name and date of birth exists',
            matchingPatients: duplicates,
          });
        }

        const patient = await tx.patient.create({
          data: {
            ...patientData,
            hospitalId,
            createdBy: context.userId,
            createdByRole: context.role,
          },
          select: patientSelect,
        });

        if (input.consent) {
          const createdConsent = await this.consent.createConsentInTransaction(
            tx,
            patient.id,
            hospitalId,
            context,
            request,
            input.consent,
          );
          signatureFileKey = createdConsent.signatureFileKey;
        }

        const output = toPatientResponse(
          patient,
          input.consent ? 'valid' : 'pending',
        );
        await this.audit.record(
          {
            ...buildAuditContext(context, request),
            action: AuditAction.CREATED,
            itemType: AuditItemType.PATIENT,
            itemId: patient.id,
            patientId: patient.id,
            changes: diffObjects(
              {},
              {
                ...patientData,
                consentStatus: output.consentStatus,
              },
            ),
          },
          tx,
        );
        return output;
      });
    } catch (error) {
      if (signatureFileKey) {
        await this.consent.removePreparedSignature(signatureFileKey);
      }
      if (isUniqueConstraintError(error)) {
        const conflictingId = await this.findConflictingHn(
          hospitalId,
          patientData.patientHn,
        );
        throw hnExistsConflict(conflictingId);
      }
      throw error;
    }
  }

  async list(context: AuthContext, query: ListPatientsDto) {
    const hospitalId = requireHospital(context);
    if (query.includeDeleted && context.role !== 'hospital_admin') {
      throw new ForbiddenException();
    }

    const includeDeleted = query.includeDeleted === true;
    const deletedFilter = includeDeleted
      ? Prisma.empty
      : Prisma.sql`AND p.status = 'active' AND p.deleted_at IS NULL`;
    const search = query.search?.trim().replace(/\s+/g, ' ');
    const searchFilter = search ? makeSearchFilter(search) : Prisma.empty;
    const showHidden = query.showHidden === true;
    const hiddenFilter = showHidden
      ? Prisma.empty
      : Prisma.sql`AND p.hidden = FALSE`;
    const addedByMeFilter = query.addedByMe
      ? Prisma.sql`AND p."createdBy" = ${context.userId}::uuid`
      : Prisma.empty;
    let tagFilter = Prisma.empty;
    if (query.tagIds?.length) {
      const uniqueTagIds = [...new Set(query.tagIds)];
      const ownTags = await this.prisma.userTag.findMany({
        where: {
          userId: context.userId,
          hospitalId,
          id: { in: uniqueTagIds },
        },
        select: { id: true },
      });
      if (ownTags.length !== uniqueTagIds.length) {
        throw new NotFoundException('Tag not found');
      }
      const tagIdFilter = Prisma.join(
        uniqueTagIds.map((tagId) => Prisma.sql`${tagId}::uuid`),
      );
      tagFilter = Prisma.sql`AND EXISTS (
        SELECT 1 FROM user_tag_assignments uta
        WHERE uta.user_id = ${context.userId}::uuid
          AND uta.hospital_id = p."hospitalId"
          AND uta.patient_id = p.id
          AND uta.tag_id IN (${tagIdFilter})
      )`;
    }
    const personalFilters = Prisma.sql`${hiddenFilter}${tagFilter}${addedByMeFilter}`;
    if (!query.cursor) {
      const patients = await this.prisma.patient.findMany({
        where: {
          hospitalId,
          ...(includeDeleted ? {} : { status: 'active', deletedAt: null }),
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          patientHn: true,
          createdAt: true,
          createdBy: true,
          photoLogs: {
            where: { status: 'active', deletedAt: null },
            select: { capturedAt: true },
            orderBy: { capturedAt: 'desc' },
            take: 1,
          },
          consents: {
            select: { status: true },
            orderBy: { consentedAt: 'desc' },
            take: 1,
          },
          hiddenForUsers: {
            where: { userId: context.userId, hospitalId },
            select: { hiddenAt: true },
          },
          tagAssignments: {
            where: { userId: context.userId, hospitalId },
            select: {
              tag: { select: { id: true, tagName: true, color: true } },
            },
            orderBy: { tag: { tagName: 'asc' } },
          },
        },
      });
      const uniqueTagIds = new Set(query.tagIds ?? []);
      const normalizedSearch = search?.toLowerCase();
      const filtered = patients.filter((patient) => {
        if (!showHidden && patient.hiddenForUsers.length) return false;
        if (query.addedByMe && patient.createdBy !== context.userId)
          return false;
        if (
          uniqueTagIds.size &&
          !patient.tagAssignments.some(({ tag }) => uniqueTagIds.has(tag.id))
        ) {
          return false;
        }
        if (normalizedSearch) {
          const searchable =
            `${patient.firstName} ${patient.lastName} ${patient.patientHn}`.toLowerCase();
          if (!searchable.includes(normalizedSearch)) return false;
        }
        return true;
      });
      filtered.sort((a, b) => {
        if (query.sort === 'name') {
          return (
            `${a.lastName} ${a.firstName}`.localeCompare(
              `${b.lastName} ${b.firstName}`,
            ) || a.id.localeCompare(b.id)
          );
        }
        if (query.sort === 'createdAt') {
          return (
            b.createdAt.getTime() - a.createdAt.getTime() ||
            b.id.localeCompare(a.id)
          );
        }
        const aVisit = a.photoLogs[0]?.capturedAt?.getTime() ?? 0;
        const bVisit = b.photoLogs[0]?.capturedAt?.getTime() ?? 0;
        return bVisit - aVisit || a.id.localeCompare(b.id);
      });
      const items = filtered.slice(0, query.limit);
      const photoUrls = await this.profile.photoUrls(
        hospitalId,
        items.map(({ id }) => id),
      );
      return {
        items: items.map((patient) => ({
          id: patient.id,
          name: `${patient.firstName} ${patient.lastName}`,
          patientHn: patient.patientHn,
          lastVisit: patient.photoLogs[0]?.capturedAt ?? null,
          consentStatus: patient.consents[0]?.status ?? 'pending',
          hidden: patient.hiddenForUsers.length > 0,
          photoUrl: photoUrls.get(patient.id) ?? null,
          tags: patient.tagAssignments.map(({ tag }) => ({
            id: tag.id,
            name: tag.tagName,
            color: tag.color,
          })),
        })),
        nextCursor:
          filtered.length > query.limit ? (items.at(-1)?.id ?? null) : null,
      };
    }
    let cursorFilter = Prisma.empty;
    if (query.cursor) {
      const anchorRows = await this.queryPatientRows(
        hospitalId,
        context.userId,
        deletedFilter,
        searchFilter,
        personalFilters,
        Prisma.sql`AND p.id = ${query.cursor}::uuid`,
        sortOrder(query.sort),
        1,
      );
      const anchor = anchorRows[0];
      if (!anchor) throw new BadRequestException('Invalid patient cursor');
      cursorFilter = cursorAfter(query.sort, anchor);
    }

    const orderBy = sortOrder(query.sort);
    const rows = await this.queryPatientRows(
      hospitalId,
      context.userId,
      deletedFilter,
      searchFilter,
      personalFilters,
      cursorFilter,
      orderBy,
      query.limit + 1,
    );
    const hasMore = rows.length > query.limit;
    const items = rows.slice(0, query.limit);
    const photoUrls = await this.profile.photoUrls(
      hospitalId,
      items.map(({ id }) => id),
    );
    return {
      items: items.map((patient) => ({
        id: patient.id,
        name: `${patient.firstName} ${patient.lastName}`,
        patientHn: patient.patientHn,
        lastVisit: patient.lastVisit,
        consentStatus: patient.consentStatus,
        hidden: patient.hidden,
        photoUrl: photoUrls.get(patient.id) ?? null,
        tags: patient.tags,
      })),
      nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
    };
  }

  async recordExport(
    context: AuthContext,
    request: Request,
    patientId: string,
    kind: RecordPatientExportDto['kind'],
  ): Promise<void> {
    const hospitalId = requireHospital(context);
    const patient = await this.prisma.patient.findFirst({
      where: {
        id: patientId,
        hospitalId,
        status: 'active',
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    await this.audit.record({
      ...buildAuditContext(context, request),
      action: AuditAction.EXPORT,
      itemType: AuditItemType.PATIENT,
      itemId: patient.id,
      patientId: patient.id,
      changes: { kind },
    });
  }

  async getById(context: AuthContext, request: Request, patientId: string) {
    const hospitalId = requireHospital(context);
    const result = await this.prisma.$transaction(async (tx) => {
      const patient = await tx.patient.findFirst({
        where: {
          id: patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: {
          ...patientSelect,
          _count: {
            select: {
              photoLogs: {
                where: { status: 'active', deletedAt: null },
              },
            },
          },
        },
      });
      if (!patient) throw new NotFoundException('Patient not found');
      const [
        lastVisit,
        photoCount,
        latestConsent,
        ownTags,
        hiddenRow,
        currentDiagnosis,
      ] = await Promise.all([
        tx.photoLog.findFirst({
          where: {
            hospitalId,
            patientId,
            status: 'active',
            deletedAt: null,
          },
          orderBy: { capturedAt: 'desc' },
          select: { capturedAt: true },
        }),
        tx.photo.count({
          where: {
            hospitalId,
            patientId,
            status: 'active',
            deletedAt: null,
          },
        }),
        tx.patientConsent.findFirst({
          where: { hospitalId, patientId },
          orderBy: { consentedAt: 'desc' },
          select: { status: true },
        }),
        tx.userTagAssignment.findMany({
          where: {
            userId: context.userId,
            hospitalId,
            patientId,
          },
          select: {
            tag: {
              select: { id: true, tagName: true, color: true },
            },
          },
          orderBy: { tag: { tagName: 'asc' } },
        }),
        tx.userHiddenPatient.findUnique({
          where: {
            userId_patientId: {
              userId: context.userId,
              patientId,
            },
          },
          select: { hiddenAt: true },
        }),
        tx.patientDiagnosisHistory.findFirst({
          where: { hospitalId, patientId, endedAt: null },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            diagnosisLabel: true,
            versions: {
              orderBy: { version: 'desc' },
              take: 1,
              select: { diagnosisLabel: true },
            },
          },
        }),
      ]);
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.VIEW,
          itemType: AuditItemType.PATIENT,
          itemId: patient.id,
          patientId: patient.id,
        },
        tx,
      );
      return {
        ...toPatientResponse(patient, latestConsent?.status ?? 'pending'),
        diagnosisLabel:
          currentDiagnosis?.versions[0]?.diagnosisLabel ??
          currentDiagnosis?.diagnosisLabel ??
          null,
        lastVisit: lastVisit?.capturedAt ?? null,
        logCount: patient._count.photoLogs,
        photoCount,
        hidden: hiddenRow !== null,
        tags: ownTags.map(({ tag }) => ({
          id: tag.id,
          name: tag.tagName,
          color: tag.color,
        })),
      };
    });
    const photoUrls = await this.profile.photoUrls(hospitalId, [patientId]);
    return { ...result, photoUrl: photoUrls.get(patientId) ?? null };
  }

  async replaceTags(context: AuthContext, patientId: string, tagIds: string[]) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const patient = await tx.patient.findFirst({
        where: {
          id: patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!patient) throw new NotFoundException('Patient not found');

      const uniqueTagIds = [...new Set(tagIds)];
      if (uniqueTagIds.length) {
        const ownTags = await tx.userTag.findMany({
          where: {
            userId: context.userId,
            hospitalId,
            id: { in: uniqueTagIds },
          },
          select: { id: true },
        });
        if (ownTags.length !== uniqueTagIds.length) {
          throw new NotFoundException('Tag not found');
        }
      }

      await tx.userTagAssignment.deleteMany({
        where: {
          userId: context.userId,
          hospitalId,
          patientId,
        },
      });
      if (uniqueTagIds.length) {
        await tx.userTagAssignment.createMany({
          data: uniqueTagIds.map((tagId) => ({
            tagId,
            userId: context.userId,
            hospitalId,
            patientId,
          })),
          skipDuplicates: true,
        });
      }
      const tags = await tx.userTagAssignment.findMany({
        where: {
          userId: context.userId,
          hospitalId,
          patientId,
        },
        select: {
          tag: { select: { id: true, tagName: true, color: true } },
        },
        orderBy: { tag: { tagName: 'asc' } },
      });
      return {
        tags: tags.map(({ tag }) => ({
          id: tag.id,
          name: tag.tagName,
          color: tag.color,
        })),
      };
    });
  }

  async hide(context: AuthContext, patientId: string) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const patient = await tx.patient.findFirst({
        where: {
          id: patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!patient) throw new NotFoundException('Patient not found');
      await tx.userHiddenPatient.upsert({
        where: {
          userId_patientId: {
            userId: context.userId,
            patientId,
          },
        },
        create: {
          userId: context.userId,
          hospitalId,
          patientId,
        },
        update: {},
      });
      return { hidden: true };
    });
  }

  async unhide(context: AuthContext, patientId: string) {
    const hospitalId = requireHospital(context);
    const patient = await this.prisma.patient.findFirst({
      where: {
        id: patientId,
        hospitalId,
        status: 'active',
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
    await this.prisma.userHiddenPatient.deleteMany({
      where: {
        userId: context.userId,
        hospitalId,
        patientId,
      },
    });
    return { hidden: false };
  }

  async update(
    context: AuthContext,
    request: Request,
    patientId: string,
    input: UpdatePatientDto,
  ) {
    const hospitalId = requireHospital(context);
    const updates = toUpdateData(input);
    if (!Object.keys(updates).length) {
      throw new BadRequestException(
        'At least one patient field must be provided',
      );
    }
    validateDateOfBirth(input.dateOfBirth ?? undefined);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.patient.findFirst({
          where: {
            id: patientId,
            hospitalId,
            status: 'active',
            deletedAt: null,
          },
          select: patientSelect,
        });
        if (!current) throw new NotFoundException('Patient not found');
        if (
          current.updatedAt.getTime() !==
          new Date(input.expectedUpdatedAt).getTime()
        ) {
          throw new ConflictException({
            code: 'STALE',
            message: 'Patient has changed since it was loaded',
            current: toPatientResponse(
              current,
              await this.getConsentStatus(tx, hospitalId, patientId),
            ),
          });
        }
        if (
          typeof updates.patientHn === 'string' &&
          updates.patientHn.toUpperCase() !== current.patientHn.toUpperCase()
        ) {
          await this.assertHnAvailable(
            tx,
            hospitalId,
            updates.patientHn,
            patientId,
          );
        }
        const updated = await tx.patient.update({
          where: { id: patientId },
          data: { ...updates, updatedAt: new Date() },
          select: patientSelect,
        });
        if (updated.patientHn !== current.patientHn) {
          await renamePatientPhotos(
            tx,
            hospitalId,
            patientId,
            updated.patientHn,
          );
        }
        await this.audit.record(
          {
            ...buildAuditContext(context, request),
            action: AuditAction.UPDATED,
            itemType: AuditItemType.PATIENT,
            itemId: patientId,
            patientId,
            changes: diffObjects(
              selectAuditValues(current),
              selectAuditValues(updated),
            ),
          },
          tx,
        );
        return toPatientResponse(
          updated,
          await this.getConsentStatus(tx, hospitalId, patientId),
        );
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const conflictingId =
          typeof updates.patientHn === 'string'
            ? await this.findConflictingHn(
                hospitalId,
                updates.patientHn,
                patientId,
              )
            : undefined;
        throw hnExistsConflict(conflictingId);
      }
      throw error;
    }
  }

  async softDelete(
    context: AuthContext,
    request: Request,
    patientId: string,
    reason?: string,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.patient.findFirst({
        where: {
          id: patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: patientSelect,
      });
      if (!current) throw new NotFoundException('Patient not found');
      const deletedAt = new Date();
      const deleted = await tx.patient.update({
        where: { id: patientId },
        data: {
          status: 'deleted',
          deletedAt,
          deletedBy: context.userId,
          deletionReason: reason?.trim() || null,
          updatedAt: deletedAt,
        },
        select: patientSelect,
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.SOFT_DELETED,
          itemType: AuditItemType.PATIENT,
          itemId: patientId,
          patientId,
          changes: diffObjects(
            { status: current.status, deletionReason: current.deletionReason },
            { status: deleted.status, deletionReason: deleted.deletionReason },
          ),
        },
        tx,
      );
      return { success: true };
    });
  }

  async restore(context: AuthContext, request: Request, patientId: string) {
    const hospitalId = requireHospital(context);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.patient.findFirst({
          where: {
            id: patientId,
            hospitalId,
            status: 'deleted',
            deletedAt: { not: null },
          },
          select: patientSelect,
        });
        if (!current) throw new NotFoundException('Patient not found');
        await this.assertHnAvailable(
          tx,
          hospitalId,
          current.patientHn,
          patientId,
        );
        const updated = await tx.patient.update({
          where: { id: patientId },
          data: {
            status: 'active',
            deletedAt: null,
            deletedBy: null,
            deletionReason: null,
            updatedAt: new Date(),
          },
          select: patientSelect,
        });
        await this.audit.record(
          {
            ...buildAuditContext(context, request),
            action: AuditAction.RESTORED,
            itemType: AuditItemType.PATIENT,
            itemId: patientId,
            patientId,
            changes: diffObjects(
              {
                status: current.status,
                deletionReason: current.deletionReason,
              },
              {
                status: updated.status,
                deletionReason: updated.deletionReason,
              },
            ),
          },
          tx,
        );
        return toPatientResponse(
          updated,
          await this.getConsentStatus(tx, hospitalId, patientId),
        );
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const patient = await this.prisma.patient.findFirst({
          where: { id: patientId, hospitalId, status: 'deleted' },
          select: { patientHn: true },
        });
        const conflictingId = patient
          ? await this.findConflictingHn(
              hospitalId,
              patient.patientHn,
              patientId,
            )
          : undefined;
        throw hnExistsConflict(conflictingId);
      }
      throw error;
    }
  }

  private async requirePublishedConsent(
    tx: Prisma.TransactionClient,
    hospitalId: string,
  ) {
    const version = await tx.consentStatementVersion.findFirst({
      where: { hospitalId, status: 'published' },
      select: { id: true },
    });
    if (!version) {
      throw new ConflictException({
        code: 'CONSENT_NOT_PUBLISHED',
        message: 'No consent statement is published for this hospital',
      });
    }
  }

  /** Preview of the HN the next new patient will get if none is typed. */
  async nextHn(context: AuthContext) {
    const hospitalId = requireHospital(context);
    return { patientHn: await nextAutoHn(this.prisma, hospitalId) };
  }

  private async assertHnAvailable(
    tx: Prisma.TransactionClient,
    hospitalId: string,
    patientHn: string,
    exceptPatientId?: string,
  ) {
    const existing = await tx.patient.findFirst({
      where: {
        hospitalId,
        patientHn: { equals: patientHn, mode: 'insensitive' },
        status: 'active',
        deletedAt: null,
        ...(exceptPatientId ? { id: { not: exceptPatientId } } : {}),
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'HN_EXISTS',
        message: 'Patient HN already exists in this hospital',
        existingPatientId: existing.id,
      });
    }
  }

  private async findConflictingHn(
    hospitalId: string,
    patientHn: string,
    exceptPatientId?: string,
  ): Promise<string | undefined> {
    const existing = await this.prisma.patient.findFirst({
      where: {
        hospitalId,
        patientHn: { equals: patientHn, mode: 'insensitive' },
        status: 'active',
        deletedAt: null,
        ...(exceptPatientId ? { id: { not: exceptPatientId } } : {}),
      },
      select: { id: true },
    });
    return existing?.id;
  }

  private async getConsentStatus(
    tx: Prisma.TransactionClient,
    hospitalId: string,
    patientId: string,
  ): Promise<string> {
    const consent = await tx.patientConsent.findFirst({
      where: { hospitalId, patientId },
      orderBy: { consentedAt: 'desc' },
      select: { status: true },
    });
    return consent?.status ?? 'pending';
  }

  private async queryPatientRows(
    hospitalId: string,
    userId: string,
    deletedFilter: Prisma.Sql,
    searchFilter: Prisma.Sql,
    personalFilters: Prisma.Sql,
    cursorFilter: Prisma.Sql,
    orderBy: Prisma.Sql,
    limit: number,
  ) {
    return this.prisma.$queryRaw<PatientListRow[]>(Prisma.sql`
      WITH patient_rows AS (
        SELECT
          p.id,
          p.hospital_id AS "hospitalId",
          p.created_by AS "createdBy",
          p.first_name AS "firstName",
          p.last_name AS "lastName",
          p.patient_hn AS "patientHn",
          p.created_at AS "createdAt",
          EXISTS (
            SELECT 1 FROM user_hidden_patients hp
            WHERE hp.user_id = ${userId}::uuid
              AND hp.hospital_id = p.hospital_id
              AND hp.patient_id = p.id
          ) AS "hidden",
          COALESCE((
            SELECT json_agg(
              json_build_object(
                'id', ut.id,
                'name', ut.tag_name,
                'color', ut.color
              ) ORDER BY ut.tag_name
            )
            FROM user_tag_assignments uta
            JOIN user_tags ut
              ON ut.id = uta.tag_id
             AND ut.user_id = uta.user_id
             AND ut.hospital_id = uta.hospital_id
            WHERE uta.user_id = ${userId}::uuid
              AND uta.hospital_id = p.hospital_id
              AND uta.patient_id = p.id
          ), '[]'::json) AS "tags",
          (
            SELECT MAX(pl.captured_at)
            FROM photo_logs pl
            WHERE pl.hospital_id = p.hospital_id
              AND pl.patient_id = p.id
              AND pl.status = 'active'
              AND pl.deleted_at IS NULL
          ) AS "lastVisit",
          COALESCE((
            SELECT pc.status
            FROM patient_consents pc
            WHERE pc.hospital_id = p.hospital_id
              AND pc.patient_id = p.id
            ORDER BY pc.consented_at DESC
            LIMIT 1
          ), 'pending') AS "consentStatus"
        FROM patients p
        WHERE p.hospital_id = ${hospitalId}::uuid
        ${deletedFilter}
      )
      SELECT p.id, p."hospitalId", p."firstName", p."lastName", p."patientHn",
             p."lastVisit", p."consentStatus", p."createdAt",
             p.hidden, p.tags
      FROM patient_rows p
      WHERE TRUE
      ${searchFilter}
      ${personalFilters}
      ${cursorFilter}
      ORDER BY ${orderBy}
      LIMIT ${limit}
    `);
  }
}

const patientSelect = {
  id: true,
  hospitalId: true,
  patientHn: true,
  firstName: true,
  lastName: true,
  gender: true,
  dateOfBirth: true,
  nationality: true,
  mobilePhone: true,
  email: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  deletedBy: true,
  deletionReason: true,
} as const;

function requireHospital(context: AuthContext): string {
  if (!context.hospitalId) throw new ForbiddenException();
  return context.hospitalId;
}

function toPatientData(input: CreatePatientDto) {
  return {
    patientHn: input.patientHn?.trim() ?? '',
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    gender: input.gender ?? null,
    dateOfBirth: input.dateOfBirth
      ? new Date(`${input.dateOfBirth.slice(0, 10)}T00:00:00.000Z`)
      : null,
    nationality: (input.nationality ?? 'TH').toUpperCase(),
    mobilePhone: input.mobilePhone?.trim() ?? null,
    email: input.email?.trim() ?? null,
  };
}

function toUpdateData(input: UpdatePatientDto): Prisma.PatientUpdateInput {
  return {
    ...(input.patientHn !== undefined
      ? { patientHn: input.patientHn.trim() }
      : {}),
    ...(input.firstName !== undefined
      ? { firstName: input.firstName.trim() }
      : {}),
    ...(input.lastName !== undefined
      ? { lastName: input.lastName.trim() }
      : {}),
    ...(input.gender !== undefined ? { gender: input.gender } : {}),
    ...(input.dateOfBirth !== undefined
      ? {
          dateOfBirth: input.dateOfBirth
            ? new Date(`${input.dateOfBirth.slice(0, 10)}T00:00:00.000Z`)
            : null,
        }
      : {}),
    ...(input.nationality !== undefined
      ? { nationality: input.nationality?.toUpperCase() ?? null }
      : {}),
    ...(input.mobilePhone !== undefined
      ? { mobilePhone: input.mobilePhone?.trim() ?? null }
      : {}),
    ...(input.email !== undefined
      ? { email: input.email?.trim() ?? null }
      : {}),
  };
}

function toPatientResponse(
  patient: Record<string, unknown>,
  consentStatus: string,
) {
  const publicPatient = omitFields(patient, [
    'hospitalId',
    'deletedBy',
    'deletedAt',
    'deletionReason',
    'status',
  ]);
  return { ...publicPatient, consentStatus };
}

function validateDateOfBirth(value?: string): void {
  if (value && value.slice(0, 10) > new Date().toISOString().slice(0, 10)) {
    throw new BadRequestException('dateOfBirth cannot be in the future');
  }
}

function selectAuditValues(patient: Record<string, unknown>) {
  return omitFields(patient, [
    'id',
    'hospitalId',
    'status',
    'createdAt',
    'updatedAt',
    'deletedAt',
    'deletedBy',
    'deletionReason',
  ]);
}

function omitFields(
  value: Record<string, unknown>,
  fields: string[],
): Record<string, unknown> {
  const excluded = new Set(fields);
  return Object.fromEntries(
    Object.entries(value).filter(([field]) => !excluded.has(field)),
  );
}

function isUniqueConstraintError(
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function hnExistsConflict(existingPatientId?: string): ConflictException {
  return new ConflictException({
    code: 'HN_EXISTS',
    message: 'Patient HN already exists in this hospital',
    ...(existingPatientId ? { existingPatientId } : {}),
  });
}

function makeSearchFilter(search: string): Prisma.Sql {
  const escaped = search.replace(/[\\%_]/g, '\\$&');
  const compact = escaped.replace(/\s+/g, '');
  const pattern = `%${escaped}%`;
  const compactPattern = `%${compact}%`;
  return Prisma.sql`AND (
    p."firstName" ILIKE ${pattern}
    OR p."lastName" ILIKE ${pattern}
    OR (p."firstName" || ' ' || p."lastName") ILIKE ${pattern}
    OR p."patientHn" ILIKE ${pattern}
    OR regexp_replace(p."firstName" || p."lastName", '\\s+', '', 'g') ILIKE ${compactPattern}
  )`;
}

function sortOrder(sort: PatientSort): Prisma.Sql {
  if (sort === 'name') {
    return Prisma.sql`lower(p."lastName") ASC, lower(p."firstName") ASC, p.id ASC`;
  }
  if (sort === 'createdAt') {
    return Prisma.sql`p."createdAt" DESC, p.id DESC`;
  }
  return Prisma.sql`p."lastVisit" DESC NULLS LAST, p.id ASC`;
}

function cursorAfter(
  sort: PatientSort,
  cursor: PatientListRow & { createdAt?: Date },
): Prisma.Sql {
  if (sort === 'name') {
    return Prisma.sql`AND (
      lower(p."lastName"), lower(p."firstName"), p.id
    ) > (
      lower(${cursor.lastName}), lower(${cursor.firstName}), ${cursor.id}::uuid
    )`;
  }
  if (sort === 'createdAt') {
    return Prisma.sql`AND (p."createdAt", p.id) < (
      ${cursor.createdAt}, ${cursor.id}::uuid
    )`;
  }
  if (!cursor.lastVisit) {
    return Prisma.sql`AND p."lastVisit" IS NULL AND p.id > ${cursor.id}::uuid`;
  }
  return Prisma.sql`AND (
    p."lastVisit" < ${cursor.lastVisit}
    OR (p."lastVisit" = ${cursor.lastVisit} AND p.id > ${cursor.id}::uuid)
    OR p."lastVisit" IS NULL
  )`;
}

/**
 * Stored photo file names start with the HN, so an HN change renames every
 * photo of the patient (deleted ones too) in the same transaction. The patient
 * row is locked by the update, so uploads and corrections wait for it.
 */
async function renamePatientPhotos(
  tx: Prisma.TransactionClient,
  hospitalId: string,
  patientId: string,
  patientHn: string,
): Promise<void> {
  const photos = await tx.photo.findMany({
    where: { hospitalId, patientId },
    select: {
      id: true,
      area: true,
      digit: true,
      mode: true,
      takenAt: true,
      contentType: true,
      originalFileKey: true,
    },
  });
  for (const photo of photos) {
    await tx.photo.update({
      where: { id: photo.id },
      data: {
        fileName: photoFileName({
          ...photo,
          patientHn,
          extension: photoExtension(photo.contentType, photo.originalFileKey),
        }),
      },
    });
  }
}
