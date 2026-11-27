import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Prisma, type Photo } from '@prisma/client';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { isISO8601, isUUID } from 'class-validator';
import type { AuthContext } from '../auth/auth.types';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { diffObjects } from '../audit/diff-objects';
import { ConsentService } from '../consent/consent.service';
import { StorageService } from '../media/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateNoteDto } from './dto/create-note.dto';
import type { UpdateNoteDto } from './dto/update-note.dto';
import type { UpdatePhotoDto } from './dto/update-photo.dto';
import type { UpdatePhotoLogDto } from './dto/update-photo-log.dto';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const LOG_WINDOW_MS = 4 * 60 * 60 * 1000;
const PRESIGNED_URL_SECONDS = 300;
const AREAS = ['left_hand', 'right_hand', 'left_foot', 'right_foot'] as const;
const MODES = ['clinical', 'dermoscope'] as const;
const SOURCES = ['camera', 'gallery'] as const;

type Area = (typeof AREAS)[number];
type Mode = (typeof MODES)[number];

interface UploadFields {
  area: Area;
  digit: number;
  mode: Mode;
  takenAt: Date;
  source: (typeof SOURCES)[number];
  clientSessionId: string;
  idempotencyKey: string;
  deviceType: string | null;
  cropSettings: Prisma.InputJsonValue | undefined;
  rotationDegrees: number;
  startNewLog: boolean;
}

interface SupportedImage {
  extension: 'jpg' | 'png' | 'heic';
  contentType: 'image/jpeg' | 'image/png' | 'image/heic';
}

@Injectable()
export class PhotoLogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consent: ConsentService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async upload(
    context: AuthContext,
    request: Request,
    patientId: string,
    file: Express.Multer.File | undefined,
    rawFields: Record<string, string>,
  ) {
    const hospitalId = requireHospital(context);
    await this.requireActivePatient(patientId, hospitalId);
    await this.consent.assertValidConsent(patientId, hospitalId);

    if (!file) throw new BadRequestException('A photo file is required');
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new PayloadTooLargeException('Photo exceeds 25 MB');
    }

    const image = detectImageType(file.buffer);
    if (!image) {
      throw new UnsupportedMediaTypeException(
        'Only JPEG, PNG, and HEIC photos are supported',
      );
    }
    const fields = parseUploadFields(rawFields);

    const existing = await this.findIdempotentPhoto(
      context.userId,
      fields.idempotencyKey,
    );
    if (existing) {
      if (
        existing.hospitalId !== hospitalId ||
        existing.patientId !== patientId
      ) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'The idempotency key was already used for another photo',
        });
      }
      return {
        idempotent: true,
        photo: await this.toPhotoResponse(existing),
      };
    }

    const details = await imageDetails(file.buffer, image);
    const photoId = randomUUID();
    const originalFileKey = `hospitals/${hospitalId}/patients/${patientId}/photos/${photoId}/original.${image.extension}`;
    const thumbnailFileKey = details.thumbnail
      ? `hospitals/${hospitalId}/patients/${patientId}/photos/${photoId}/thumbnail.jpg`
      : null;
    const uploadedKeys: string[] = [];
    let created: Photo;

    try {
      await this.storage.putObject(
        originalFileKey,
        file.buffer,
        image.contentType,
      );
      uploadedKeys.push(originalFileKey);
      if (details.thumbnail && thumbnailFileKey) {
        await this.storage.putObject(
          thumbnailFileKey,
          details.thumbnail,
          'image/jpeg',
        );
        uploadedKeys.push(thumbnailFileKey);
      }

      created = await this.prisma.$transaction(async (tx) => {
        const log = await this.selectOrCreateLog(
          tx,
          context,
          patientId,
          hospitalId,
          fields,
          request,
        );
        const photo = await tx.photo.create({
          data: {
            id: photoId,
            hospitalId,
            patientId,
            photoLogId: log.id,
            area: fields.area,
            digit: fields.digit,
            mode: fields.mode,
            takenAt: fields.takenAt,
            source: fields.source,
            capturedBy: context.userId,
            capturedByRole: context.role,
            deviceType: fields.deviceType,
            clientPhotoId: fields.idempotencyKey,
            uploadStatus: 'uploaded',
            originalFileKey,
            thumbnailFileKey,
            contentType: image.contentType,
            fileSizeBytes: BigInt(file.size),
            originalWidthPixels: details.width,
            originalHeightPixels: details.height,
            cropSettings: fields.cropSettings,
            rotationDegrees: fields.rotationDegrees,
          },
        });

        await this.audit.record(
          {
            ...buildAuditContext(context, request),
            action: AuditAction.CREATED,
            itemType: AuditItemType.PHOTO,
            itemId: photo.id,
            patientId,
            changes: {
              photoLogId: log.id,
              area: fields.area,
              digit: fields.digit,
              mode: fields.mode,
              takenAt: fields.takenAt.toISOString(),
              source: fields.source,
              uploadStatus: 'uploaded',
            },
          },
          tx,
        );
        return photo;
      });
    } catch (error) {
      await this.removeUploadedObjects(uploadedKeys, error);
      if (isUniqueConstraintError(error)) {
        const duplicate = await this.findIdempotentPhoto(
          context.userId,
          fields.idempotencyKey,
        );
        if (duplicate) {
          if (
            duplicate.hospitalId !== hospitalId ||
            duplicate.patientId !== patientId
          ) {
            throw new ConflictException({
              code: 'IDEMPOTENCY_KEY_REUSED',
              message: 'The idempotency key was already used for another photo',
            });
          }
          return {
            idempotent: true,
            photo: await this.toPhotoResponse(duplicate),
          };
        }
      }
      throw error;
    }
    return { idempotent: false, photo: await this.toPhotoResponse(created) };
  }

  async list(
    context: AuthContext,
    patientId: string,
    query: Record<string, string>,
  ) {
    const hospitalId = requireHospital(context);
    await this.requireActivePatient(patientId, hospitalId);
    const filters = parseListFilters(query);
    const where: Prisma.PhotoLogWhereInput = {
      hospitalId,
      patientId,
      status: 'active',
      deletedAt: null,
      ...(filters.capturedBy ? { capturedBy: filters.capturedBy } : {}),
      ...(filters.area || filters.mode
        ? {
            photos: {
              some: {
                status: 'active',
                deletedAt: null,
                ...(filters.area ? { area: filters.area } : {}),
                ...(filters.mode ? { mode: filters.mode } : {}),
              },
            },
          }
        : {}),
    };

    if (filters.cursor) {
      const cursorExists = await this.prisma.photoLog.findFirst({
        where: { ...where, id: filters.cursor },
        select: { id: true },
      });
      if (!cursorExists) throw new NotFoundException('Photo log not found');
    }
    const [totalLogs, totalPhotos, rows] = await Promise.all([
      this.prisma.photoLog.count({ where }),
      this.prisma.photo.count({
        where: {
          hospitalId,
          patientId,
          status: 'active',
          deletedAt: null,
          photoLog: where,
          ...(filters.area ? { area: filters.area } : {}),
          ...(filters.mode ? { mode: filters.mode } : {}),
        },
      }),
      this.prisma.photoLog.findMany({
        where,
        orderBy: [{ capturedAt: 'desc' }, { id: 'desc' }],
        take: filters.limit + 1,
        ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
        include: {
          capturer: { select: { firstName: true, lastName: true } },
          photos: {
            where: { status: 'active', deletedAt: null },
            select: { area: true, mode: true },
          },
          notes: {
            where: { status: 'active', deletedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { createdAt: true },
          },
        },
      }),
    ]);

    const hasMore = rows.length > filters.limit;
    const page = hasMore ? rows.slice(0, filters.limit) : rows;
    return {
      items: page.map((log) => ({
        id: log.id,
        capturedAt: log.capturedAt,
        capturedBy: {
          id: log.capturedBy,
          firstName: log.capturer.firstName,
          lastName: log.capturer.lastName,
        },
        clinicalPhotoCount: log.photos.filter(
          (photo) => photo.mode === 'clinical',
        ).length,
        dermoscopePhotoCount: log.photos.filter(
          (photo) => photo.mode === 'dermoscope',
        ).length,
        areas: [...new Set(log.photos.map((photo) => photo.area))],
        latestNoteStartedAt: log.notes[0]?.createdAt ?? null,
      })),
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
      totalLogs,
      totalPhotos,
    };
  }

  async getById(context: AuthContext, request: Request, logId: string) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const log = await tx.photoLog.findFirst({
        where: {
          id: logId,
          hospitalId,
          status: 'active',
          deletedAt: null,
          patient: { status: 'active', deletedAt: null },
        },
        include: {
          capturer: { select: { id: true, firstName: true, lastName: true } },
          photos: {
            where: { status: 'active', deletedAt: null },
            select: { mode: true, area: true },
          },
          notes: {
            where: { status: 'active', deletedAt: null },
            orderBy: { createdAt: 'asc' },
            include: {
              author: {
                select: {
                  id: true,
                  title: true,
                  firstName: true,
                  lastName: true,
                },
              },
              versions: {
                orderBy: { editedAt: 'desc' },
                take: 1,
                include: {
                  editor: {
                    select: {
                      id: true,
                      title: true,
                      firstName: true,
                      lastName: true,
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!log) throw new NotFoundException('Photo log not found');

      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.VIEW,
          itemType: AuditItemType.PHOTO_LOG,
          itemId: log.id,
          patientId: log.patientId,
        },
        tx,
      );
      return {
        id: log.id,
        patientId: log.patientId,
        capturedAt: log.capturedAt,
        capturedBy: log.capturer,
        clinicalPhotoCount: log.photos.filter(
          (photo) => photo.mode === 'clinical',
        ).length,
        dermoscopePhotoCount: log.photos.filter(
          (photo) => photo.mode === 'dermoscope',
        ).length,
        countsByMode: countBy(log.photos, 'mode'),
        countsByArea: countBy(log.photos, 'area'),
        notes: log.notes.map((note) => {
          const latestEdit = note.versions[0];
          return {
            id: note.id,
            text: note.currentText,
            photoId: note.photoId,
            author: note.author,
            role: note.authorRole,
            createdAt: note.createdAt,
            editedBy: latestEdit
              ? {
                  ...latestEdit.editor,
                  role: latestEdit.editorRole,
                }
              : null,
            editedAt: latestEdit?.editedAt ?? null,
          };
        }),
      };
    });
  }

  async gallery(
    context: AuthContext,
    patientId: string,
    query: Record<string, string>,
  ) {
    const hospitalId = requireHospital(context);
    await this.requireActivePatient(patientId, hospitalId);
    const filters = parseGalleryFilters(query);
    const photos = await this.prisma.photo.findMany({
      where: {
        hospitalId,
        patientId,
        status: 'active',
        deletedAt: null,
        photoLog: {
          hospitalId,
          patientId,
          status: 'active',
          deletedAt: null,
          patient: { status: 'active', deletedAt: null },
        },
        ...(filters.area ? { area: filters.area } : {}),
        ...(filters.digit ? { digit: filters.digit } : {}),
        ...(filters.mode ? { mode: filters.mode } : {}),
      },
      orderBy: [{ photoLog: { capturedAt: 'desc' } }, { takenAt: 'desc' }],
      include: {
        photoLog: { select: { id: true, capturedAt: true } },
        capturer: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    const groups = new Map<
      string,
      {
        photoLogId: string;
        capturedAt: Date;
        photos: Array<Record<string, unknown>>;
      }
    >();
    for (const photo of photos) {
      const group = groups.get(photo.photoLogId) ?? {
        photoLogId: photo.photoLogId,
        capturedAt: photo.photoLog.capturedAt,
        photos: [],
      };
      group.photos.push(await this.toGalleryPhoto(photo));
      groups.set(photo.photoLogId, group);
    }
    return { groups: [...groups.values()] };
  }

  async updatePhoto(
    context: AuthContext,
    request: Request,
    photoId: string,
    input: UpdatePhotoDto,
  ) {
    const hospitalId = requireHospital(context);
    const keys = Object.keys(input);
    if (!keys.length)
      throw new BadRequestException('At least one field is required');

    return this.prisma.$transaction(async (tx) => {
      const current = await tx.photo.findFirst({
        where: {
          id: photoId,
          hospitalId,
          status: 'active',
          deletedAt: null,
          photoLog: {
            status: 'active',
            deletedAt: null,
            patient: { status: 'active', deletedAt: null },
          },
        },
      });
      if (!current) throw new NotFoundException('Photo not found');

      const data: Prisma.PhotoUpdateInput = {
        ...(input.area !== undefined ? { area: input.area } : {}),
        ...(input.digit !== undefined ? { digit: input.digit } : {}),
        ...(input.mode !== undefined ? { mode: input.mode } : {}),
        ...(input.cropSettings !== undefined
          ? {
              cropSettings:
                input.cropSettings === null
                  ? Prisma.DbNull
                  : (input.cropSettings as Prisma.InputJsonObject),
            }
          : {}),
        ...(input.rotationDegrees !== undefined
          ? { rotationDegrees: input.rotationDegrees }
          : {}),
      };
      const updated = await tx.photo.update({
        where: { id: current.id },
        data,
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.UPDATED,
          itemType: AuditItemType.PHOTO,
          itemId: current.id,
          patientId: current.patientId,
          changes: diffObjects(
            {
              area: current.area,
              digit: current.digit,
              mode: current.mode,
              cropSettings: current.cropSettings,
              rotationDegrees: current.rotationDegrees,
            },
            {
              area: updated.area,
              digit: updated.digit,
              mode: updated.mode,
              cropSettings: updated.cropSettings,
              rotationDegrees: updated.rotationDegrees,
            },
          ),
        },
        tx,
      );
      return this.toPhotoResponse(updated);
    });
  }

  async deletePhoto(
    context: AuthContext,
    request: Request,
    photoId: string,
    reason?: string,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.photo.findFirst({
        where: {
          id: photoId,
          hospitalId,
          status: 'active',
          deletedAt: null,
          photoLog: {
            status: 'active',
            deletedAt: null,
            patient: { status: 'active', deletedAt: null },
          },
        },
      });
      if (!current) throw new NotFoundException('Photo not found');
      const deletedAt = new Date();
      const deleted = await tx.photo.update({
        where: { id: current.id },
        data: {
          status: 'deleted',
          deletedAt,
          deletedBy: context.userId,
          deletionReason: reason?.trim() || null,
        },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.SOFT_DELETED,
          itemType: AuditItemType.PHOTO,
          itemId: current.id,
          patientId: current.patientId,
          changes: diffObjects(
            photoAuditValues(current),
            photoAuditValues(deleted),
          ),
        },
        tx,
      );
      return { success: true };
    });
  }

  async restorePhoto(context: AuthContext, request: Request, photoId: string) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.photo.findFirst({
        where: {
          id: photoId,
          hospitalId,
          status: 'deleted',
          deletedAt: { not: null },
          photoLog: {
            status: 'active',
            deletedAt: null,
            patient: { status: 'active', deletedAt: null },
          },
        },
      });
      if (!current) throw new NotFoundException('Photo not found');
      const restored = await tx.photo.update({
        where: { id: current.id },
        data: {
          status: 'active',
          deletedAt: null,
          deletedBy: null,
          deletionReason: null,
        },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.RESTORED,
          itemType: AuditItemType.PHOTO,
          itemId: current.id,
          patientId: current.patientId,
          changes: diffObjects(
            photoAuditValues(current),
            photoAuditValues(restored),
          ),
        },
        tx,
      );
      return this.toPhotoResponse(restored);
    });
  }

  async updateLog(
    context: AuthContext,
    request: Request,
    logId: string,
    input: UpdatePhotoLogDto,
  ) {
    const hospitalId = requireHospital(context);
    const capturedAt = new Date(input.capturedAt);
    if (Number.isNaN(capturedAt.getTime())) {
      throw new BadRequestException('capturedAt must be an ISO date-time');
    }
    return this.prisma.$transaction(async (tx) => {
      const current = await this.findActiveLog(tx, logId, hospitalId);
      if (!current) throw new NotFoundException('Photo log not found');
      const updated = await tx.photoLog.update({
        where: { id: current.id },
        data: { capturedAt },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.UPDATED,
          itemType: AuditItemType.PHOTO_LOG,
          itemId: current.id,
          patientId: current.patientId,
          changes: diffObjects(
            { capturedAt: current.capturedAt },
            { capturedAt: updated.capturedAt },
          ),
        },
        tx,
      );
      return { id: updated.id, capturedAt: updated.capturedAt };
    });
  }

  async deleteLog(
    context: AuthContext,
    request: Request,
    logId: string,
    reason?: string,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.findActiveLog(tx, logId, hospitalId);
      if (!current) throw new NotFoundException('Photo log not found');
      const [photosHidden, notesHidden] = await Promise.all([
        tx.photo.count({
          where: {
            hospitalId,
            photoLogId: current.id,
            status: 'active',
            deletedAt: null,
          },
        }),
        tx.note.count({
          where: {
            hospitalId,
            photoLogId: current.id,
            status: 'active',
            deletedAt: null,
          },
        }),
      ]);
      const deletedAt = new Date();
      const deleted = await tx.photoLog.update({
        where: { id: current.id },
        data: {
          status: 'deleted',
          deletedAt,
          deletedBy: context.userId,
          deletionReason: reason?.trim() || null,
        },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.SOFT_DELETED,
          itemType: AuditItemType.PHOTO_LOG,
          itemId: current.id,
          patientId: current.patientId,
          changes: {
            ...diffObjects(logAuditValues(current), logAuditValues(deleted)),
            photosHidden: { old: 0, new: photosHidden },
            notesHidden: { old: 0, new: notesHidden },
          },
        },
        tx,
      );
      return { success: true, photosHidden, notesHidden };
    });
  }

  async restoreLog(context: AuthContext, request: Request, logId: string) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.photoLog.findFirst({
        where: {
          id: logId,
          hospitalId,
          status: 'deleted',
          deletedAt: { not: null },
          patient: { status: 'active', deletedAt: null },
        },
      });
      if (!current) throw new NotFoundException('Photo log not found');
      const restored = await tx.photoLog.update({
        where: { id: current.id },
        data: {
          status: 'active',
          deletedAt: null,
          deletedBy: null,
          deletionReason: null,
        },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.RESTORED,
          itemType: AuditItemType.PHOTO_LOG,
          itemId: current.id,
          patientId: current.patientId,
          changes: diffObjects(
            logAuditValues(current),
            logAuditValues(restored),
          ),
        },
        tx,
      );
      return { id: restored.id, capturedAt: restored.capturedAt };
    });
  }

  async createNote(
    context: AuthContext,
    request: Request,
    logId: string,
    input: CreateNoteDto,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const log = await this.findActiveLog(tx, logId, hospitalId);
      if (!log) throw new NotFoundException('Photo log not found');
      if (input.photoId) {
        const photo = await tx.photo.findFirst({
          where: {
            id: input.photoId,
            hospitalId,
            patientId: log.patientId,
            photoLogId: log.id,
            status: 'active',
            deletedAt: null,
          },
          select: { id: true },
        });
        if (!photo) throw new NotFoundException('Photo not found');
      }

      const created = await tx.note.create({
        data: {
          hospitalId,
          photoLogId: log.id,
          photoId: input.photoId ?? null,
          authorId: context.userId,
          authorRole: context.role,
          currentText: input.text,
        },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.CREATED,
          itemType: AuditItemType.NOTE,
          itemId: created.id,
          patientId: log.patientId,
          changes: diffObjects({}, { text: created.currentText }),
        },
        tx,
      );
      return created;
    });
  }

  async updateNote(
    context: AuthContext,
    request: Request,
    noteId: string,
    input: UpdateNoteDto,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.findActiveNote(tx, noteId, hospitalId);
      if (!current) throw new NotFoundException('Note not found');
      if (current.currentText === input.text) {
        throw new BadRequestException('Note text has not changed');
      }
      const previousVersion = await tx.noteVersion.aggregate({
        where: { noteId: current.id },
        _max: { versionNumber: true },
      });
      const editedAt = new Date();
      await tx.noteVersion.create({
        data: {
          noteId: current.id,
          versionNumber: (previousVersion._max.versionNumber ?? 0) + 1,
          textContent: current.currentText,
          editedBy: context.userId,
          editorRole: context.role,
          editedAt,
        },
      });
      const updated = await tx.note.update({
        where: { id: current.id },
        data: { currentText: input.text, updatedAt: editedAt },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.UPDATED,
          itemType: AuditItemType.NOTE,
          itemId: current.id,
          patientId: current.photoLog.patientId,
          changes: diffObjects(
            { text: current.currentText },
            { text: updated.currentText },
          ),
        },
        tx,
      );
      return {
        id: updated.id,
        text: updated.currentText,
        updatedAt: updated.updatedAt,
      };
    });
  }

  async listNoteVersions(
    context: AuthContext,
    request: Request,
    noteId: string,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const note = await this.findActiveNote(tx, noteId, hospitalId);
      if (!note) throw new NotFoundException('Note not found');
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.VIEW,
          itemType: AuditItemType.NOTE,
          itemId: note.id,
          patientId: note.photoLog.patientId,
        },
        tx,
      );
      const versions = await tx.noteVersion.findMany({
        where: { noteId: note.id },
        orderBy: [{ versionNumber: 'asc' }],
        include: {
          editor: {
            select: { id: true, title: true, firstName: true, lastName: true },
          },
        },
      });
      return {
        items: versions.map((version) => ({
          versionNumber: version.versionNumber,
          text: version.textContent,
          editedBy: {
            ...version.editor,
            role: version.editorRole,
          },
          editedAt: version.editedAt,
        })),
      };
    });
  }

  async deleteNote(
    context: AuthContext,
    request: Request,
    noteId: string,
    reason?: string,
  ) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.findActiveNote(tx, noteId, hospitalId);
      if (!current) throw new NotFoundException('Note not found');
      const deletedAt = new Date();
      const deleted = await tx.note.update({
        where: { id: current.id },
        data: { status: 'deleted', deletedAt, deletedBy: context.userId },
      });
      const changes = diffObjects(
        {
          text: current.currentText,
          status: current.status,
          deletedAt: current.deletedAt,
          deletedBy: current.deletedBy,
        },
        {
          text: deleted.currentText,
          status: deleted.status,
          deletedAt: deleted.deletedAt,
          deletedBy: deleted.deletedBy,
        },
      );
      changes.text = { old: current.currentText, new: deleted.currentText };
      changes.reason = { old: null, new: reason?.trim() || null };
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.SOFT_DELETED,
          itemType: AuditItemType.NOTE,
          itemId: current.id,
          patientId: current.photoLog.patientId,
          changes,
        },
        tx,
      );
      return { success: true };
    });
  }

  async restoreNote(context: AuthContext, request: Request, noteId: string) {
    const hospitalId = requireHospital(context);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.note.findFirst({
        where: {
          id: noteId,
          hospitalId,
          status: 'deleted',
          deletedAt: { not: null },
          photoLog: {
            status: 'active',
            deletedAt: null,
            patient: { status: 'active', deletedAt: null },
          },
        },
        include: { photoLog: { select: { patientId: true } } },
      });
      if (!current) throw new NotFoundException('Note not found');
      const restored = await tx.note.update({
        where: { id: current.id },
        data: { status: 'active', deletedAt: null, deletedBy: null },
      });
      const changes = diffObjects(
        {
          text: current.currentText,
          status: current.status,
          deletedAt: current.deletedAt,
          deletedBy: current.deletedBy,
        },
        {
          text: restored.currentText,
          status: restored.status,
          deletedAt: restored.deletedAt,
          deletedBy: restored.deletedBy,
        },
      );
      changes.text = { old: current.currentText, new: restored.currentText };
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.RESTORED,
          itemType: AuditItemType.NOTE,
          itemId: current.id,
          patientId: current.photoLog.patientId,
          changes,
        },
        tx,
      );
      return { id: restored.id, text: restored.currentText };
    });
  }

  async recentlyDeleted(
    context: AuthContext,
    request: Request,
    patientId: string,
  ) {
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
      const [logs, photos, notes] = await Promise.all([
        tx.photoLog.findMany({
          where: {
            hospitalId,
            patientId,
            status: 'deleted',
            deletedAt: { not: null },
            deletedBy: { not: null },
          },
          include: {
            deleter: {
              select: {
                id: true,
                title: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        }),
        tx.photo.findMany({
          where: {
            hospitalId,
            patientId,
            status: 'deleted',
            deletedAt: { not: null },
            deletedBy: { not: null },
          },
          include: {
            deleter: {
              select: {
                id: true,
                title: true,
                firstName: true,
                lastName: true,
              },
            },
            photoLog: { select: { id: true } },
          },
        }),
        tx.note.findMany({
          where: {
            hospitalId,
            status: 'deleted',
            deletedAt: { not: null },
            deletedBy: { not: null },
            photoLog: {
              patientId,
            },
          },
          include: {
            deleter: {
              select: {
                id: true,
                title: true,
                firstName: true,
                lastName: true,
              },
            },
            photoLog: { select: { id: true } },
          },
        }),
      ]);
      const noteDeletionAudits = notes.length
        ? await tx.auditLog.findMany({
            where: {
              itemType: AuditItemType.NOTE,
              itemId: { in: notes.map(({ id }) => id) },
              action: AuditAction.SOFT_DELETED,
              hospitalId,
            },
            orderBy: { occurredAt: 'desc' },
            select: { itemId: true, changes: true },
          })
        : [];
      const noteReasons = new Map<string, string | null>();
      for (const entry of noteDeletionAudits) {
        if (!entry.itemId || noteReasons.has(entry.itemId)) continue;
        const changes =
          typeof entry.changes === 'object' &&
          entry.changes !== null &&
          !Array.isArray(entry.changes)
            ? entry.changes
            : null;
        const reason = changes?.reason;
        const newReason =
          typeof reason === 'object' &&
          reason !== null &&
          !Array.isArray(reason) &&
          'new' in reason
            ? reason.new
            : null;
        noteReasons.set(
          entry.itemId,
          typeof newReason === 'string' ? newReason : null,
        );
      }
      const items = [
        ...logs.map((log) => ({
          itemType: 'photo_log',
          id: log.id,
          photoLogId: log.id,
          deletedAt: log.deletedAt,
          deletedBy: log.deleter,
          reason: log.deletionReason,
          capturedAt: log.capturedAt,
        })),
        ...photos.map((photo) => ({
          itemType: 'photo',
          id: photo.id,
          photoLogId: photo.photoLogId,
          deletedAt: photo.deletedAt,
          deletedBy: photo.deleter,
          reason: photo.deletionReason,
          area: photo.area,
          digit: photo.digit,
          mode: photo.mode,
        })),
        ...notes.map((note) => ({
          itemType: 'note',
          id: note.id,
          photoLogId: note.photoLogId,
          deletedAt: note.deletedAt,
          deletedBy: note.deleter,
          reason: noteReasons.get(note.id) ?? null,
          text: note.currentText,
        })),
      ];
      items.sort(
        (left, right) =>
          (right.deletedAt?.getTime() ?? 0) - (left.deletedAt?.getTime() ?? 0),
      );
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.VIEW,
          itemType: AuditItemType.PATIENT,
          itemId: patientId,
          patientId,
        },
        tx,
      );
      return { items };
    });
  }

  private findActiveLog(
    tx: Prisma.TransactionClient,
    logId: string,
    hospitalId: string,
  ) {
    return tx.photoLog.findFirst({
      where: {
        id: logId,
        hospitalId,
        status: 'active',
        deletedAt: null,
        patient: { status: 'active', deletedAt: null },
      },
    });
  }

  private findActiveNote(
    tx: Prisma.TransactionClient,
    noteId: string,
    hospitalId: string,
  ) {
    return tx.note.findFirst({
      where: {
        id: noteId,
        hospitalId,
        status: 'active',
        deletedAt: null,
        photoLog: {
          status: 'active',
          deletedAt: null,
          patient: { status: 'active', deletedAt: null },
        },
      },
      include: { photoLog: { select: { patientId: true } } },
    });
  }

  private async selectOrCreateLog(
    tx: Prisma.TransactionClient,
    context: AuthContext,
    patientId: string,
    hospitalId: string,
    fields: UploadFields,
    request: Request,
  ) {
    let log = await tx.photoLog.findFirst({
      where: {
        hospitalId,
        patientId,
        capturedBy: context.userId,
        clientSessionId: fields.clientSessionId,
      },
    });

    if (log && (log.status !== 'active' || log.deletedAt)) {
      throw new ConflictException('This capture session is no longer active');
    }

    if (!log && !fields.startNewLog) {
      const latest = await tx.photoLog.findFirst({
        where: {
          hospitalId,
          patientId,
          capturedBy: context.userId,
          status: 'active',
          deletedAt: null,
        },
        orderBy: [{ capturedAt: 'desc' }, { id: 'desc' }],
      });
      if (
        latest &&
        Math.abs(fields.takenAt.getTime() - latest.capturedAt.getTime()) <=
          LOG_WINDOW_MS
      ) {
        log = latest;
      }
    }

    const auditContext = buildAuditContext(context, request);
    if (!log) {
      return tx.photoLog
        .create({
          data: {
            id: randomUUID(),
            hospitalId,
            patientId,
            capturedAt: fields.takenAt,
            capturedBy: context.userId,
            capturedByRole: context.role,
            clientSessionId: fields.clientSessionId,
          },
        })
        .then(async (created) => {
          await this.audit.record(
            {
              ...auditContext,
              action: AuditAction.CREATED,
              itemType: AuditItemType.PHOTO_LOG,
              itemId: created.id,
              patientId,
              changes: {
                capturedAt: fields.takenAt.toISOString(),
                clientSessionId: fields.clientSessionId,
              },
            },
            tx,
          );
          return created;
        });
    }

    if (fields.takenAt < log.capturedAt) {
      const previousCapturedAt = log.capturedAt;
      log = await tx.photoLog.update({
        where: { id: log.id },
        data: { capturedAt: fields.takenAt },
      });
      await this.audit.record(
        {
          ...auditContext,
          action: AuditAction.UPDATED,
          itemType: AuditItemType.PHOTO_LOG,
          itemId: log.id,
          patientId,
          changes: {
            capturedAt: {
              old: previousCapturedAt.toISOString(),
              new: fields.takenAt.toISOString(),
            },
          },
        },
        tx,
      );
    }
    return log;
  }

  private async findIdempotentPhoto(userId: string, idempotencyKey: string) {
    return this.prisma.photo.findFirst({
      where: { capturedBy: userId, clientPhotoId: idempotencyKey },
    });
  }

  private async requireActivePatient(patientId: string, hospitalId: string) {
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
  }

  private async toPhotoResponse(photo: Photo) {
    const [originalUrl, thumbnailUrl] = await Promise.all([
      this.storage.presignedGetUrl(
        photo.originalFileKey,
        PRESIGNED_URL_SECONDS,
      ),
      photo.thumbnailFileKey
        ? this.storage.presignedGetUrl(
            photo.thumbnailFileKey,
            PRESIGNED_URL_SECONDS,
          )
        : Promise.resolve(null),
    ]);
    return {
      id: photo.id,
      photoLogId: photo.photoLogId,
      area: photo.area,
      digit: photo.digit,
      mode: photo.mode,
      takenAt: photo.takenAt,
      source: photo.source,
      capturedBy: photo.capturedBy,
      capturedByRole: photo.capturedByRole,
      deviceType: photo.deviceType,
      contentType: photo.contentType,
      fileSizeBytes: photo.fileSizeBytes?.toString() ?? null,
      originalWidthPixels: photo.originalWidthPixels,
      originalHeightPixels: photo.originalHeightPixels,
      rotationDegrees: photo.rotationDegrees,
      originalUrl,
      thumbnailUrl,
      thumbnailAvailable: thumbnailUrl !== null,
      thumbnailWarning:
        thumbnailUrl === null ? 'HEIC_THUMBNAIL_UNAVAILABLE' : null,
    };
  }

  private async toGalleryPhoto(
    photo: Photo & {
      photoLog: { id: string; capturedAt: Date };
      capturer: { id: string; firstName: string; lastName: string };
    },
  ) {
    const [originalUrl, thumbnailUrl] = await Promise.all([
      this.storage.presignedGetUrl(
        photo.originalFileKey,
        PRESIGNED_URL_SECONDS,
      ),
      photo.thumbnailFileKey
        ? this.storage.presignedGetUrl(
            photo.thumbnailFileKey,
            PRESIGNED_URL_SECONDS,
          )
        : Promise.resolve(null),
    ]);
    return {
      id: photo.id,
      area: photo.area,
      digit: photo.digit,
      mode: photo.mode,
      takenAt: photo.takenAt,
      capturedBy: photo.capturer,
      originalUrl,
      thumbnailUrl,
      thumbnailWarning:
        thumbnailUrl === null ? 'HEIC_THUMBNAIL_UNAVAILABLE' : null,
    };
  }

  private async removeUploadedObjects(
    keys: string[],
    originalError: unknown,
  ): Promise<void> {
    const cleanupErrors: unknown[] = [];
    for (const key of keys) {
      try {
        await this.storage.removeObject(key);
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    if (cleanupErrors.length) {
      throw new AggregateError(
        [originalError, ...cleanupErrors],
        'Photo upload failed and uploaded storage objects could not all be removed',
      );
    }
  }
}

function requireHospital(context: AuthContext): string {
  if (!context.hospitalId) {
    throw new NotFoundException('Patient not found');
  }
  return context.hospitalId;
}

function parseUploadFields(fields: Record<string, string>): UploadFields {
  const area = fields.area;
  if (!AREAS.includes(area as Area)) {
    throw new BadRequestException('area must be a supported nail position');
  }
  const digit = Number(fields.digit);
  if (!Number.isInteger(digit) || digit < 1 || digit > 5) {
    throw new BadRequestException('digit must be an integer from 1 to 5');
  }
  const mode = fields.mode;
  if (!MODES.includes(mode as Mode)) {
    throw new BadRequestException('mode must be clinical or dermoscope');
  }
  if (
    !isISO8601(fields.takenAt) ||
    !Number.isFinite(Date.parse(fields.takenAt))
  ) {
    throw new BadRequestException('takenAt must be an ISO 8601 date-time');
  }
  const source = fields.source;
  if (!SOURCES.includes(source as (typeof SOURCES)[number])) {
    throw new BadRequestException('source must be camera or gallery');
  }
  if (!isUUID(fields.clientSessionId) || !isUUID(fields.idempotencyKey)) {
    throw new BadRequestException(
      'clientSessionId and idempotencyKey must be UUIDs',
    );
  }
  const rotationDegrees =
    fields.rotationDegrees === undefined || fields.rotationDegrees === ''
      ? 0
      : Number(fields.rotationDegrees);
  if (
    !Number.isSafeInteger(rotationDegrees) ||
    rotationDegrees < -32768 ||
    rotationDegrees > 32767
  ) {
    throw new BadRequestException('rotationDegrees must be a small integer');
  }
  if (fields.deviceType && fields.deviceType.length > 100) {
    throw new BadRequestException('deviceType must be 100 characters or fewer');
  }

  let cropSettings: Prisma.InputJsonValue | undefined;
  if (fields.cropSettings !== undefined && fields.cropSettings !== '') {
    try {
      const parsed: unknown = JSON.parse(fields.cropSettings);
      if (
        parsed === null ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed)
      ) {
        throw new Error('cropSettings must be a JSON object');
      }
      cropSettings = parsed;
    } catch {
      throw new BadRequestException('cropSettings must be a JSON object');
    }
  }

  let startNewLog = false;
  if (fields.startNewLog !== undefined && fields.startNewLog !== '') {
    if (fields.startNewLog !== 'true' && fields.startNewLog !== 'false') {
      throw new BadRequestException('startNewLog must be true or false');
    }
    startNewLog = fields.startNewLog === 'true';
  }

  return {
    area: area as Area,
    digit,
    mode: mode as Mode,
    takenAt: new Date(fields.takenAt),
    source: source as (typeof SOURCES)[number],
    clientSessionId: fields.clientSessionId,
    idempotencyKey: fields.idempotencyKey,
    deviceType: fields.deviceType || null,
    cropSettings,
    rotationDegrees,
    startNewLog,
  };
}

function parseListFilters(query: Record<string, string>) {
  const limit = parseLimit(query.limit);
  const cursor = query.cursor || undefined;
  if (cursor && !isUUID(cursor))
    throw new BadRequestException('Invalid cursor');
  const area = parseOptionalEnum(query.area, AREAS, 'area');
  const mode = parseOptionalEnum(query.mode, MODES, 'mode');
  const capturedBy = query.capturedBy || undefined;
  if (capturedBy && !isUUID(capturedBy)) {
    throw new BadRequestException('capturedBy must be a UUID');
  }
  return { limit, cursor, area, mode, capturedBy };
}

function parseGalleryFilters(query: Record<string, string>) {
  const area = parseOptionalEnum(query.area, AREAS, 'area');
  const mode = parseOptionalEnum(query.mode, MODES, 'mode');
  let digit: number | undefined;
  if (query.digit !== undefined) {
    digit = Number(query.digit);
    if (!Number.isInteger(digit) || digit < 1 || digit > 5) {
      throw new BadRequestException('digit must be an integer from 1 to 5');
    }
  }
  return { area, mode, digit };
}

function parseOptionalEnum<const T extends readonly string[]>(
  value: string | undefined,
  choices: T,
  field: string,
): T[number] | undefined {
  if (value === undefined || value === '') return undefined;
  if (!choices.includes(value)) {
    throw new BadRequestException(`${field} has an unsupported value`);
  }
  return value;
}

function parseLimit(value: string | undefined): number {
  if (value === undefined || value === '') return 20;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new BadRequestException('limit must be an integer from 1 to 100');
  }
  return limit;
}

function detectImageType(buffer: Buffer): SupportedImage | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { extension: 'jpg', contentType: 'image/jpeg' };
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    return { extension: 'png', contentType: 'image/png' };
  }
  if (buffer.length >= 16 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brands = [
      buffer.toString('ascii', 8, 12),
      ...Array.from(
        { length: Math.floor((Math.min(buffer.length, 64) - 16) / 4) },
        (_, index) => buffer.toString('ascii', 16 + index * 4, 20 + index * 4),
      ),
    ];
    if (
      brands.some((brand) => ['heic', 'heix', 'hevc', 'hevx'].includes(brand))
    ) {
      return { extension: 'heic', contentType: 'image/heic' };
    }
  }
  return null;
}

async function imageDetails(
  buffer: Buffer,
  image: SupportedImage,
): Promise<{
  width: number | null;
  height: number | null;
  thumbnail: Buffer | null;
}> {
  let metadata: sharp.Metadata | undefined;
  try {
    metadata = await sharp(buffer).metadata();
  } catch {
    if (image.extension !== 'heic') {
      throw new UnsupportedMediaTypeException(
        'The uploaded image could not be decoded',
      );
    }
  }
  if (metadata) {
    try {
      const thumbnail = await sharp(buffer)
        .resize({
          width: 400,
          height: 400,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg()
        .toBuffer();
      return {
        width: metadata.width ?? null,
        height: metadata.height ?? null,
        thumbnail,
      };
    } catch {
      if (image.extension !== 'heic') {
        throw new UnsupportedMediaTypeException(
          'The uploaded image could not be decoded',
        );
      }
    }
  }
  return {
    width: metadata?.width ?? null,
    height: metadata?.height ?? null,
    thumbnail: null,
  };
}

function countBy(
  photos: Array<{ [key: string]: string }>,
  key: 'mode' | 'area',
): Record<string, number> {
  return photos.reduce<Record<string, number>>((counts, photo) => {
    counts[photo[key]] = (counts[photo[key]] ?? 0) + 1;
    return counts;
  }, {});
}

function photoAuditValues(photo: Photo) {
  return {
    area: photo.area,
    digit: photo.digit,
    mode: photo.mode,
    cropSettings: photo.cropSettings,
    rotationDegrees: photo.rotationDegrees,
    status: photo.status,
    deletedAt: photo.deletedAt,
    deletedBy: photo.deletedBy,
    deletionReason: photo.deletionReason,
  };
}

function logAuditValues(log: {
  capturedAt: Date;
  status: string;
  deletedAt: Date | null;
  deletedBy: string | null;
  deletionReason: string | null;
}) {
  return {
    capturedAt: log.capturedAt,
    status: log.status,
    deletedAt: log.deletedAt,
    deletedBy: log.deletedBy,
    deletionReason: log.deletionReason,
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
