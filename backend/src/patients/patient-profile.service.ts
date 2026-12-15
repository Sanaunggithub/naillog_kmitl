import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { AuthContext } from '../auth/auth.types';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { diffObjects } from '../audit/diff-objects';
import { detectImageType, imageDetails } from '../media/image-processing';
import { StorageService } from '../media/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import type { EditDiagnosisRecordDto } from './dto/edit-diagnosis-record.dto';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const PRESIGNED_URL_SECONDS = 300;
const MIN_DISTINCT_PATIENTS_FOR_DIAGNOSIS_SUGGESTION = 5;

interface DiagnosisSuggestionRow {
  label: string;
}

interface RecentPatientRow {
  id: string;
  firstName: string;
  lastName: string;
  patientHn: string;
  lastViewedAt: Date;
}

@Injectable()
export class PatientProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async uploadPhoto(
    context: AuthContext,
    request: Request,
    patientId: string,
    file: Express.Multer.File | undefined,
  ) {
    const hospitalId = requireHospital(context);
    await this.requireActivePatient(patientId, hospitalId);
    if (!file) throw new BadRequestException('A photo file is required');
    if (
      file.size > MAX_UPLOAD_BYTES ||
      file.buffer.byteLength > MAX_UPLOAD_BYTES
    ) {
      throw new PayloadTooLargeException('Photo exceeds 25 MB');
    }

    const image = detectImageType(file.buffer);
    if (!image) {
      throw new UnsupportedMediaTypeException(
        'Only JPEG, PNG, and HEIC photos are supported',
      );
    }
    const details = await imageDetails(file.buffer, image);
    const photoId = randomUUID();
    const fileKey = `hospitals/${hospitalId}/patients/${patientId}/profile/${photoId}.${image.extension}`;
    const thumbnailFileKey = details.thumbnail
      ? `hospitals/${hospitalId}/patients/${patientId}/profile/${photoId}.thumbnail.jpg`
      : null;
    const widthPixels = details.thumbnail ? details.width : null;
    const heightPixels = details.thumbnail ? details.height : null;
    const uploadedKeys: string[] = [];

    try {
      await this.storage.putObject(fileKey, file.buffer, image.contentType);
      uploadedKeys.push(fileKey);
      if (details.thumbnail && thumbnailFileKey) {
        await this.storage.putObject(
          thumbnailFileKey,
          details.thumbnail,
          'image/jpeg',
        );
        uploadedKeys.push(thumbnailFileKey);
      }

      return await this.prisma.$transaction(async (tx) => {
        await this.lockActivePatient(patientId, hospitalId, tx);
        const previous = await tx.patientPhoto.findMany({
          where: { hospitalId, patientId, isCurrent: true, deletedAt: null },
          select: { id: true },
        });
        await tx.patientPhoto.updateMany({
          where: { hospitalId, patientId, isCurrent: true, deletedAt: null },
          data: { isCurrent: false },
        });
        const photo = await tx.patientPhoto.create({
          data: {
            id: photoId,
            hospitalId,
            patientId,
            fileKey,
            contentType: image.contentType,
            fileSizeBytes: BigInt(file.buffer.byteLength),
            widthPixels,
            heightPixels,
            isCurrent: true,
            uploadedBy: context.userId,
          },
          select: {
            id: true,
            uploadedAt: true,
            isCurrent: true,
            contentType: true,
            fileSizeBytes: true,
            widthPixels: true,
            heightPixels: true,
          },
        });
        await this.audit.record(
          {
            ...buildAuditContext(context, request),
            action: AuditAction.CREATED,
            itemType: AuditItemType.PHOTO,
            itemId: photo.id,
            patientId,
            changes: diffObjects(
              { currentPhotoIds: previous.map(({ id }) => id) },
              {
                currentPhotoIds: [photo.id],
                contentType: image.contentType,
                fileSizeBytes: photo.fileSizeBytes,
                widthPixels: photo.widthPixels,
                heightPixels: photo.heightPixels,
              },
            ),
          },
          tx,
        );
        return {
          id: photo.id,
          uploadedAt: photo.uploadedAt,
          isCurrent: photo.isCurrent,
          contentType: photo.contentType,
          fileSizeBytes: photo.fileSizeBytes?.toString() ?? null,
          widthPixels: photo.widthPixels,
          heightPixels: photo.heightPixels,
          thumbnailUrl:
            thumbnailFileKey && details.thumbnail
              ? await this.storage.presignedGetUrl(
                  thumbnailFileKey,
                  PRESIGNED_URL_SECONDS,
                )
              : null,
        };
      });
    } catch (error) {
      const cleanupErrors: unknown[] = [];
      for (const key of uploadedKeys) {
        try {
          await this.storage.removeObject(key);
        } catch (cleanupError) {
          cleanupErrors.push(cleanupError);
        }
      }
      if (cleanupErrors.length) {
        throw new AggregateError(
          [error, ...cleanupErrors],
          'Patient photo upload failed and uploaded storage objects could not all be removed',
        );
      }
      throw error;
    }
  }

  async photoHistory(context: AuthContext, patientId: string) {
    const hospitalId = requireHospital(context);
    await this.requireActivePatient(patientId, hospitalId);
    const photos = await this.prisma.patientPhoto.findMany({
      where: { hospitalId, patientId, deletedAt: null },
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        fileKey: true,
        contentType: true,
        fileSizeBytes: true,
        widthPixels: true,
        heightPixels: true,
        isCurrent: true,
        uploadedAt: true,
        uploader: { select: { firstName: true, lastName: true } },
      },
    });
    return Promise.all(
      photos.map(async (photo) => ({
        id: photo.id,
        uploadedAt: photo.uploadedAt,
        isCurrent: photo.isCurrent,
        contentType: photo.contentType,
        fileSizeBytes: photo.fileSizeBytes?.toString() ?? null,
        widthPixels: photo.widthPixels,
        heightPixels: photo.heightPixels,
        uploader: {
          name: `${photo.uploader.firstName} ${photo.uploader.lastName}`,
        },
        thumbnailUrl:
          photo.widthPixels !== null && photo.heightPixels !== null
            ? await this.storage.presignedGetUrl(
                thumbnailKey(photo.fileKey),
                PRESIGNED_URL_SECONDS,
              )
            : null,
      })),
    );
  }

  async deleteCurrentPhoto(
    context: AuthContext,
    request: Request,
    patientId: string,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      await this.lockActivePatient(patientId, hospitalId, tx);
      const current = await tx.patientPhoto.findFirst({
        where: { hospitalId, patientId, isCurrent: true, deletedAt: null },
      });
      if (!current) throw new NotFoundException('Patient photo not found');
      const deletedAt = new Date();
      const updated = await tx.patientPhoto.update({
        where: { id: current.id },
        data: { isCurrent: false, deletedAt, deletedBy: context.userId },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.SOFT_DELETED,
          itemType: AuditItemType.PHOTO,
          itemId: current.id,
          patientId,
          changes: diffObjects(
            {
              isCurrent: current.isCurrent,
              deletedAt: current.deletedAt,
              deletedBy: current.deletedBy,
            },
            {
              isCurrent: updated.isCurrent,
              deletedAt: updated.deletedAt,
              deletedBy: updated.deletedBy,
            },
          ),
        },
        tx,
      );
      return { success: true };
    });
  }

  async setDiagnosis(
    context: AuthContext,
    request: Request,
    patientId: string,
    rawLabel: string,
  ) {
    const hospitalId = requireHospital(context);
    const label = rawLabel.trim();
    if (!label || label.length > 100) {
      throw new BadRequestException(
        'Diagnosis label must be 1 to 100 characters',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      await this.lockActivePatient(patientId, hospitalId, tx);
      const current = await tx.patientDiagnosisHistory.findFirst({
        where: { hospitalId, patientId, endedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      const currentVersion = current
        ? await tx.patientDiagnosisHistoryVersion.findFirst({
            where: { hospitalId, diagnosisRecordId: current.id },
            orderBy: { version: 'desc' },
            select: { diagnosisLabel: true },
          })
        : null;
      const currentLabel =
        currentVersion?.diagnosisLabel ?? current?.diagnosisLabel ?? null;
      if (currentLabel === label) {
        return { label, changed: false };
      }

      const now = new Date();
      const successorId = randomUUID();
      if (current) {
        await tx.patientDiagnosisHistory.update({
          where: { id: current.id },
          data: { endedAt: now },
        });
      }
      await tx.patientDiagnosisHistory.create({
        data: {
          id: successorId,
          hospitalId,
          patientId,
          diagnosisLabel: label,
          createdBy: context.userId,
          createdByRole: context.role,
          createdAt: now,
        },
      });
      if (current) {
        await tx.patientDiagnosisHistory.update({
          where: { id: current.id },
          data: { supersededBy: successorId },
        });
      }
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.UPDATED,
          itemType: AuditItemType.PATIENT,
          itemId: patientId,
          patientId,
          changes: diffObjects(
            { diagnosisLabel: currentLabel },
            { diagnosisLabel: label },
          ),
        },
        tx,
      );
      return { label, changed: true };
    });
  }

  async clearDiagnosis(
    context: AuthContext,
    request: Request,
    patientId: string,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      await this.lockActivePatient(patientId, hospitalId, tx);
      const current = await tx.patientDiagnosisHistory.findFirst({
        where: { hospitalId, patientId, endedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      if (!current) return { success: true, changed: false };
      const currentVersion = await tx.patientDiagnosisHistoryVersion.findFirst({
        where: { hospitalId, diagnosisRecordId: current.id },
        orderBy: { version: 'desc' },
        select: { diagnosisLabel: true },
      });
      const currentLabel =
        currentVersion?.diagnosisLabel ?? current.diagnosisLabel;

      const endedAt = new Date();
      await tx.patientDiagnosisHistory.update({
        where: { id: current.id },
        data: { endedAt },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.UPDATED,
          itemType: AuditItemType.PATIENT,
          itemId: patientId,
          patientId,
          changes: diffObjects(
            { diagnosisLabel: currentLabel },
            { diagnosisLabel: null },
          ),
        },
        tx,
      );
      return { success: true, changed: true };
    });
  }

  async diagnosisHistory(context: AuthContext, patientId: string) {
    const hospitalId = requireHospital(context);
    await this.requireActivePatient(patientId, hospitalId);
    const history = await this.prisma.patientDiagnosisHistory.findMany({
      where: { hospitalId, patientId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        diagnosisLabel: true,
        createdByRole: true,
        createdAt: true,
        endedAt: true,
        creator: { select: { firstName: true, lastName: true, title: true } },
        versions: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            version: true,
            diagnosisLabel: true,
            createdAt: true,
            editedByRole: true,
            editor: {
              select: { firstName: true, lastName: true, title: true },
            },
          },
        },
      },
    });
    return history.map((entry) => {
      const latestVersion = entry.versions[0];
      return {
        id: entry.id,
        label: latestVersion?.diagnosisLabel ?? entry.diagnosisLabel,
        createdBy: {
          name: `${entry.creator.firstName} ${entry.creator.lastName}`,
          title: entry.creator.title,
        },
        role: entry.createdByRole,
        createdAt: entry.createdAt,
        endedAt: entry.endedAt,
        editedBy: latestVersion
          ? {
              name: `${latestVersion.editor.firstName} ${latestVersion.editor.lastName}`,
              title: latestVersion.editor.title,
              role: latestVersion.editedByRole,
            }
          : null,
        editedAt: latestVersion?.createdAt ?? null,
        version: latestVersion?.version ?? 1,
      };
    });
  }

  async editDiagnosisRecord(
    context: AuthContext,
    request: Request,
    patientId: string,
    recordId: string,
    input: EditDiagnosisRecordDto,
  ) {
    const hospitalId = requireHospital(context);
    const label = input.label.trim();
    if (!label || label.length > 100) {
      throw new BadRequestException(
        'Diagnosis label must be 1 to 100 characters',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockActivePatient(patientId, hospitalId, tx);
      const record = await tx.patientDiagnosisHistory.findFirst({
        where: { id: recordId, hospitalId, patientId },
        select: {
          id: true,
          diagnosisLabel: true,
          versions: {
            orderBy: { version: 'desc' },
            take: 1,
            select: { diagnosisLabel: true, version: true },
          },
        },
      });
      if (!record) throw new NotFoundException('Diagnosis record not found');

      const latestVersion = record.versions[0];
      const currentVersion = latestVersion?.version ?? 1;
      const currentLabel =
        latestVersion?.diagnosisLabel ?? record.diagnosisLabel;
      const current = {
        id: record.id,
        label: currentLabel,
        version: currentVersion,
      };
      if (input.expectedVersion !== currentVersion) {
        throw new ConflictException({
          code: 'STALE',
          message: 'Diagnosis record has changed since it was loaded',
          current,
        });
      }
      if (label === currentLabel) {
        return { changed: false };
      }

      const nextVersion = currentVersion + 1;
      const now = new Date();
      await tx.patientDiagnosisHistoryVersion.create({
        data: {
          hospitalId,
          diagnosisRecordId: record.id,
          version: nextVersion,
          diagnosisLabel: label,
          editedBy: context.userId,
          editedByRole: context.role,
          createdAt: now,
        },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.UPDATED,
          itemType: AuditItemType.PATIENT,
          itemId: record.id,
          patientId,
          changes: diffObjects(
            {
              diagnosisRecordId: null,
              diagnosisLabel: currentLabel,
              version: currentVersion,
            },
            {
              diagnosisRecordId: record.id,
              diagnosisLabel: label,
              version: nextVersion,
            },
          ),
        },
        tx,
      );
      return {
        id: record.id,
        label,
        version: nextVersion,
        changed: true,
      };
    });
  }

  async diagnosisRecordVersions(
    context: AuthContext,
    patientId: string,
    recordId: string,
  ) {
    const hospitalId = requireHospital(context);
    await this.requireActivePatient(patientId, hospitalId);
    const record = await this.prisma.patientDiagnosisHistory.findFirst({
      where: { id: recordId, hospitalId, patientId },
      select: {
        id: true,
        diagnosisLabel: true,
        createdByRole: true,
        createdAt: true,
        creator: {
          select: { firstName: true, lastName: true, title: true },
        },
        versions: {
          orderBy: { version: 'asc' },
          select: {
            version: true,
            diagnosisLabel: true,
            editedByRole: true,
            createdAt: true,
            editor: {
              select: { firstName: true, lastName: true, title: true },
            },
          },
        },
      },
    });
    if (!record) throw new NotFoundException('Diagnosis record not found');

    return [
      {
        version: 1,
        label: record.diagnosisLabel,
        author: {
          name: `${record.creator.firstName} ${record.creator.lastName}`,
          title: record.creator.title,
        },
        role: record.createdByRole,
        createdAt: record.createdAt,
      },
      ...record.versions.map((version) => ({
        version: version.version,
        label: version.diagnosisLabel,
        author: {
          name: `${version.editor.firstName} ${version.editor.lastName}`,
          title: version.editor.title,
        },
        role: version.editedByRole,
        createdAt: version.createdAt,
      })),
    ];
  }

  async diagnosisSuggestions(context: AuthContext, limit: number) {
    const hospitalId = requireHospital(context);
    const rows = await this.prisma.$queryRaw<DiagnosisSuggestionRow[]>(
      Prisma.sql`
        WITH active_labels AS (
          SELECT
            pdh.patient_id,
            btrim(COALESCE(latest_version.diagnosis_label, pdh.diagnosis_label)) AS label
          FROM patient_diagnosis_history pdh
          JOIN patients p
            ON p.id = pdh.patient_id
           AND p.hospital_id = pdh.hospital_id
           AND p.status = 'active'
           AND p.deleted_at IS NULL
          LEFT JOIN LATERAL (
            SELECT pdhv.diagnosis_label
            FROM patient_diagnosis_history_versions pdhv
            WHERE pdhv.hospital_id = pdh.hospital_id
              AND pdhv.diagnosis_record_id = pdh.id
            ORDER BY pdhv.version DESC
            LIMIT 1
          ) latest_version ON TRUE
          WHERE pdh.hospital_id = ${hospitalId}::uuid
            AND pdh.ended_at IS NULL
        )
        SELECT MIN(label) AS label
        FROM active_labels
        WHERE label <> ''
          AND label !~ '[0-9@]'
        GROUP BY lower(label)
        HAVING COUNT(DISTINCT patient_id) >= ${MIN_DISTINCT_PATIENTS_FOR_DIAGNOSIS_SUGGESTION}
        ORDER BY COUNT(DISTINCT patient_id) DESC, lower(MIN(label)) ASC
        LIMIT ${limit}
      `,
    );
    return rows.map(({ label }) => label);
  }

  async recent(context: AuthContext) {
    const hospitalId = requireHospital(context);
    const rows = await this.prisma.$queryRaw<RecentPatientRow[]>(Prisma.sql`
      SELECT p.id, p.first_name AS "firstName", p.last_name AS "lastName",
             p.patient_hn AS "patientHn", MAX(a.occurred_at) AS "lastViewedAt"
      FROM audit_logs a
      JOIN patients p
        ON p.id = a.patient_id AND p.hospital_id = a.hospital_id
      WHERE a.user_id = ${context.userId}::uuid
        AND a.hospital_id = ${hospitalId}::uuid
        AND a.action = 'VIEW'
        AND a.item_type = 'patient'
        AND p.status = 'active'
        AND p.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM user_hidden_patients h
          WHERE h.user_id = ${context.userId}::uuid
            AND h.hospital_id = ${hospitalId}::uuid
            AND h.patient_id = p.id
        )
      GROUP BY p.id, p.first_name, p.last_name, p.patient_hn
      ORDER BY MAX(a.occurred_at) DESC, p.id
      LIMIT 5
    `);
    const photoUrls = await this.photoUrls(
      hospitalId,
      rows.map(({ id }) => id),
    );
    return rows.map((patient) => ({
      id: patient.id,
      name: `${patient.firstName} ${patient.lastName}`,
      patientHn: patient.patientHn,
      lastViewedAt: patient.lastViewedAt,
      photoUrl: photoUrls.get(patient.id) ?? null,
    }));
  }

  async photoUrls(hospitalId: string, patientIds: string[]) {
    if (!patientIds.length) return new Map<string, string>();
    const photos = await this.prisma.patientPhoto.findMany({
      where: {
        hospitalId,
        patientId: { in: patientIds },
        isCurrent: true,
        deletedAt: null,
      },
      select: {
        patientId: true,
        fileKey: true,
        widthPixels: true,
        heightPixels: true,
      },
    });
    const urls = await Promise.all(
      photos.map(async (photo) => ({
        patientId: photo.patientId,
        url:
          photo.widthPixels !== null && photo.heightPixels !== null
            ? await this.storage.presignedGetUrl(
                thumbnailKey(photo.fileKey),
                PRESIGNED_URL_SECONDS,
              )
            : null,
      })),
    );
    return new Map(
      urls.flatMap(({ patientId, url }) =>
        url ? [[patientId, url] as const] : [],
      ),
    );
  }

  private async requireActivePatient(
    patientId: string,
    hospitalId: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const patient = await client.patient.findFirst({
      where: {
        id: patientId,
        hospitalId,
        status: 'active',
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
  }

  private async lockActivePatient(
    patientId: string,
    hospitalId: string,
    tx: Prisma.TransactionClient,
  ) {
    const patients = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT id
      FROM patients
      WHERE id = ${patientId}::uuid
        AND hospital_id = ${hospitalId}::uuid
        AND status = 'active'
        AND deleted_at IS NULL
      FOR UPDATE
    `);
    if (!patients.length) throw new NotFoundException('Patient not found');
  }
}

function requireHospital(context: AuthContext): string {
  if (!context.hospitalId) throw new ForbiddenException();
  return context.hospitalId;
}

function thumbnailKey(fileKey: string): string {
  const extensionIndex = fileKey.lastIndexOf('.');
  return `${fileKey.slice(0, extensionIndex)}.thumbnail.jpg`;
}
