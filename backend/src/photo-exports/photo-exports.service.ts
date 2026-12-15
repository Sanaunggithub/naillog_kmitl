import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import archiver from 'archiver';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import { PassThrough, Readable } from 'node:stream';
import type { AuthContext } from '../auth/auth.types';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { StorageService } from '../media/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePhotoExportDto } from './dto/create-photo-export.dto';
import {
  bangkokParts,
  buildExportEntries,
  exportRootName,
  type ExportEntry,
} from './export-file-names';

export type PhotoExportStatus = 'pending' | 'ready' | 'failed';

export interface PhotoExportView {
  id: string;
  status: PhotoExportStatus;
  fileName: string;
  patientCount: number | null;
  photoCount: number | null;
  createdAt: string | null;
  /** When the ZIP is deleted from storage. */
  expiresAt: string | null;
  /** Only when ready: a presigned link that downloads the ZIP. */
  downloadUrl: string | null;
  downloadUrlExpiresAt: string | null;
}

interface ExportJob {
  id: string;
  hospitalId: string;
  userId: string;
  objectKey: string;
  fileName: string;
  status: PhotoExportStatus;
  /** Unknown (null) for a ZIP found in storage after a restart. */
  patientCount: number | null;
  photoCount: number | null;
  createdAt: Date;
}

const BANGKOK_OFFSET = '+07:00';
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Hospital-admin photo export: the selected patients' photos in a date range,
 * renamed and grouped by patient and photo log, zipped in the background into
 * the export bucket and downloaded through a short-lived presigned link.
 *
 * Job state is kept in memory (single backend instance, as with the admin
 * handoff codes); a finished ZIP is still found in storage after a restart.
 */
@Injectable()
export class PhotoExportsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PhotoExportsService.name);
  private readonly jobs = new Map<string, ExportJob>();
  private readonly starting = new Set<string>();
  private readonly maxFiles: number;
  private readonly maxBytes: number;
  private readonly maxConcurrency: number;
  private readonly retentionMs: number;
  private readonly urlSeconds: number;
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.maxFiles = Number(config.getOrThrow<string>('REPORT_ZIP_MAX_FILES'));
    this.maxBytes = Number(config.getOrThrow<string>('REPORT_ZIP_MAX_BYTES'));
    this.maxConcurrency = Number(
      config.getOrThrow<string>('REPORT_MAX_CONCURRENCY'),
    );
    this.retentionMs =
      Number(config.get<string>('PHOTO_EXPORT_RETENTION_HOURS') ?? '72') *
      60 *
      60 *
      1000;
    this.urlSeconds = Number(
      config.get<string>('PHOTO_EXPORT_URL_SECONDS') ?? '300',
    );
  }

  onModuleInit(): void {
    this.sweepTimer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.sweepTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  async create(
    context: AuthContext,
    request: Request,
    input: CreatePhotoExportDto,
  ): Promise<PhotoExportView> {
    const hospitalId = requireHospital(context);
    dateRange(input.from, input.to);
    const version = input.version ?? 'original';

    // The slot is taken before any await, so a double click cannot start
    // two exports; it is released once the job is registered (or fails).
    const slot = `${hospitalId}:${context.userId}`;
    const pending = [...this.jobs.values()].filter(
      (job) => job.status === 'pending',
    );
    if (
      this.starting.has(slot) ||
      pending.some(
        (job) => job.userId === context.userId && job.hospitalId === hospitalId,
      )
    ) {
      throw new ConflictException({
        code: 'EXPORT_IN_PROGRESS',
        message: 'Wait for your current export to finish.',
      });
    }
    if (pending.length + this.starting.size >= this.maxConcurrency) {
      throw new ServiceUnavailableException(
        'Photo exports are busy; retry shortly',
      );
    }
    this.starting.add(slot);
    try {
      return await this.start(context, request, input, hospitalId, version);
    } finally {
      this.starting.delete(slot);
    }
  }

  private async start(
    context: AuthContext,
    request: Request,
    input: CreatePhotoExportDto,
    hospitalId: string,
    version: 'original' | 'edited',
  ): Promise<PhotoExportView> {
    const { start, end } = dateRange(input.from, input.to);

    // BR-02: only active patients of the current hospital. One generic 404
    // whether the id is unknown, deleted or another hospital's.
    const patients = await this.prisma.patient.findMany({
      where: {
        id: { in: input.patientIds },
        hospitalId,
        status: 'active',
        deletedAt: null,
      },
      select: { id: true, patientHn: true, firstName: true, lastName: true },
    });
    if (patients.length !== input.patientIds.length) {
      throw new NotFoundException('Patient not found');
    }
    const patientById = new Map(
      patients.map((patient) => [patient.id, patient]),
    );

    const photos = await this.prisma.photo.findMany({
      where: {
        hospitalId,
        patientId: { in: input.patientIds },
        status: 'active',
        deletedAt: null,
        takenAt: { gte: start, lt: end },
        ...(input.areas?.length ? { area: { in: input.areas } } : {}),
        ...(input.digits?.length ? { digit: { in: input.digits } } : {}),
        ...(input.modes?.length ? { mode: { in: input.modes } } : {}),
        photoLog: { status: 'active', deletedAt: null },
      },
      orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
      take: this.maxFiles + 1,
      select: {
        id: true,
        patientId: true,
        area: true,
        digit: true,
        mode: true,
        takenAt: true,
        contentType: true,
        originalFileKey: true,
        displayFileKey: true,
        photoLog: { select: { id: true, capturedAt: true } },
      },
    });
    if (!photos.length) {
      throw new UnprocessableEntityException({
        code: 'NO_PHOTOS',
        message: 'No photos match the selected patients, dates and filters.',
      });
    }
    if (photos.length > this.maxFiles) throw tooLarge(this.maxFiles);

    let totalBytes = 0;
    for (const photo of photos) {
      const key =
        version === 'edited' && photo.displayFileKey
          ? photo.displayFileKey
          : photo.originalFileKey;
      const size = await this.storage.getObjectSize(key);
      if (size === null) throw new NotFoundException('Photo file not found');
      totalBytes += size;
      if (totalBytes > this.maxBytes) throw tooLarge(this.maxFiles);
    }

    const createdAt = new Date();
    const editedIds = new Set<string>();
    const entries = buildExportEntries(
      createdAt,
      photos.map((photo) => {
        const edited = version === 'edited' && Boolean(photo.displayFileKey);
        if (edited) editedIds.add(photo.id);
        return {
          photoId: photo.id,
          objectKey: edited
            ? (photo.displayFileKey as string)
            : photo.originalFileKey,
          // The display copy's type is in its key, not in content_type.
          contentType: edited ? null : photo.contentType,
          area: photo.area,
          digit: photo.digit,
          mode: photo.mode,
          takenAt: photo.takenAt,
          log: photo.photoLog,
          patient: patientById.get(photo.patientId)!,
        };
      }),
    );

    const id = randomUUID();
    const job: ExportJob = {
      id,
      hospitalId,
      userId: context.userId,
      objectKey: exportObjectKey(hospitalId, context.userId, id),
      fileName: `${exportRootName(createdAt)}.zip`,
      status: 'pending',
      patientCount: new Set(entries.map((entry) => entry.patient.id)).size,
      photoCount: entries.length,
      createdAt,
    };

    // BR-09: the export is audited before any file is delivered, one entry
    // per patient with the exported photo ids.
    const auditContext = buildAuditContext(context, request);
    await this.audit.recordMany(
      patients
        .map((patient) => ({
          patient,
          photoIds: entries
            .filter((entry) => entry.patient.id === patient.id)
            .map((entry) => entry.photoId),
        }))
        .filter(({ photoIds }) => photoIds.length > 0)
        .map(({ patient, photoIds }) => ({
          ...auditContext,
          action: AuditAction.EXPORT,
          itemType: AuditItemType.PATIENT,
          itemId: patient.id,
          patientId: patient.id,
          changes: {
            kind: 'photo_export',
            format: 'zip',
            exportId: id,
            from: input.from,
            to: input.to,
            version,
            areas: input.areas ?? null,
            digits: input.digits ?? null,
            modes: input.modes ?? null,
            photoCount: photoIds.length,
            photoIds,
          },
        })),
    );

    this.jobs.set(id, job);
    void this.build(job, entries, editedIds, totalBytes);
    return this.view(job);
  }

  async get(context: AuthContext, exportId: string): Promise<PhotoExportView> {
    const hospitalId = requireHospital(context);
    const job = this.jobs.get(exportId);
    if (job) {
      if (job.hospitalId !== hospitalId || job.userId !== context.userId) {
        throw new NotFoundException('Export not found');
      }
      if (this.isExpired(job.createdAt)) {
        throw new NotFoundException('Export not found');
      }
      return this.view(job);
    }

    // After a restart only finished ZIPs remain; the key is scoped to the
    // hospital and user, so another user's id never resolves here.
    const objectKey = exportObjectKey(hospitalId, context.userId, exportId);
    const info = await this.storage.exportObjectInfo(objectKey);
    if (!info || this.isExpired(info.lastModified)) {
      throw new NotFoundException('Export not found');
    }
    return this.view({
      id: exportId,
      hospitalId,
      userId: context.userId,
      objectKey,
      fileName: info.downloadName ?? `${exportRootName(info.lastModified)}.zip`,
      status: 'ready',
      patientCount: null,
      photoCount: null,
      createdAt: info.lastModified,
    });
  }

  private async view(job: ExportJob): Promise<PhotoExportView> {
    const ready = job.status === 'ready';
    return {
      id: job.id,
      status: job.status,
      fileName: job.fileName,
      patientCount: job.patientCount,
      photoCount: job.photoCount,
      createdAt: job.createdAt.toISOString(),
      expiresAt: new Date(
        job.createdAt.getTime() + this.retentionMs,
      ).toISOString(),
      downloadUrl: ready
        ? await this.storage.presignedExportUrl(
            job.objectKey,
            this.urlSeconds,
            job.fileName,
          )
        : null,
      downloadUrlExpiresAt: ready
        ? new Date(Date.now() + this.urlSeconds * 1000).toISOString()
        : null,
    };
  }

  private async build(
    job: ExportJob,
    entries: ExportEntry[],
    editedIds: Set<string>,
    sourceBytes: number,
  ): Promise<void> {
    const archive = archiver('zip', { store: true });
    const body = new PassThrough();
    archive.on('error', (error: Error) => body.destroy(error));
    archive.pipe(body);
    try {
      const upload = this.storage.putExportObject(
        job.objectKey,
        body,
        job.fileName,
        zipSizeBound(sourceBytes, entries),
      );
      for (const entry of entries) {
        archive.append(Readable.from(this.readObject(entry.objectKey)), {
          name: entry.path,
          date: entry.takenAt,
        });
      }
      archive.append(manifest(entries, editedIds), {
        name: `${exportRootName(job.createdAt)}/manifest.csv`,
      });
      const finished = archive.finalize();
      finished.catch(() => undefined);
      await Promise.all([upload, finished]);
      job.status = 'ready';
    } catch (error) {
      job.status = 'failed';
      archive.abort();
      body.destroy();
      this.logger.error(
        `Photo export ${job.id} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      await this.storage
        .removeExportObject(job.objectKey)
        .catch(() => undefined);
    }
  }

  private async *readObject(key: string): AsyncGenerator<Buffer> {
    const stream = await this.storage.getObjectStream(key);
    if (!stream) throw new Error('Photo file disappeared during export');
    for await (const chunk of stream) {
      yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    }
  }

  private isExpired(createdAt: Date): boolean {
    return createdAt.getTime() + this.retentionMs <= Date.now();
  }

  /** Forgets old jobs and deletes expired ZIPs (backs up the lifecycle rule). */
  async sweep(): Promise<void> {
    for (const [id, job] of this.jobs) {
      if (job.status !== 'pending' && this.isExpired(job.createdAt)) {
        this.jobs.delete(id);
      }
    }
    try {
      await this.storage.removeExportsOlderThan(
        new Date(Date.now() - this.retentionMs),
      );
    } catch (error) {
      this.logger.warn(
        `Photo export cleanup failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}

function requireHospital(context: AuthContext): string {
  if (!context.hospitalId) throw new NotFoundException();
  return context.hospitalId;
}

export function exportObjectKey(
  hospitalId: string,
  userId: string,
  exportId: string,
): string {
  return `h/${hospitalId}/u/${userId}/${exportId}.zip`;
}

/** Bangkok calendar days [from, to] as a UTC half-open range (BR-16). */
function dateRange(from: string, to: string): { start: Date; end: Date } {
  const start = new Date(`${from}T00:00:00${BANGKOK_OFFSET}`);
  const last = new Date(`${to}T00:00:00${BANGKOK_OFFSET}`);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(last.getTime()) ||
    bangkokParts(start).date !== from ||
    bangkokParts(last).date !== to
  ) {
    throw new BadRequestException('from and to must be real calendar dates');
  }
  if (start > last) {
    throw new BadRequestException('from must not be after to');
  }
  return { start, end: new Date(last.getTime() + 24 * 60 * 60 * 1000) };
}

/**
 * Files are stored uncompressed (photos do not shrink), so the ZIP is the
 * sources plus headers per entry (local + central, ZIP64 included), the
 * manifest (about 1 KB a row) and the end records.
 */
function zipSizeBound(sourceBytes: number, entries: ExportEntry[]): number {
  const perEntry = entries.reduce(
    (sum, entry) => sum + 2 * Buffer.byteLength(entry.path) + 1200,
    0,
  );
  return sourceBytes + perEntry + 64 * 1024;
}

function tooLarge(maxFiles: number): UnprocessableEntityException {
  return new UnprocessableEntityException({
    code: 'EXPORT_TOO_LARGE',
    message: `This export is too large (at most ${maxFiles} photos). Choose fewer patients or a shorter period.`,
  });
}

function manifest(entries: ExportEntry[], editedIds: Set<string>): Buffer {
  const rows = [
    [
      'file',
      'patient HN',
      'patient name',
      'photo log started',
      'photo taken',
      'area',
      'digit',
      'mode',
      'version',
      'photo id',
    ],
    ...entries.map((entry) => [
      entry.path.split('/').slice(1).join('/'),
      entry.patient.patientHn,
      `${entry.patient.firstName} ${entry.patient.lastName}`,
      bangkokDateTime(entry.log.capturedAt),
      bangkokDateTime(entry.takenAt),
      entry.area,
      String(entry.digit),
      entry.mode,
      editedIds.has(entry.photoId) ? 'edited' : 'original',
      entry.photoId,
    ]),
  ];
  // BOM so Excel opens Thai names correctly.
  return Buffer.from(
    '﻿' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n',
    'utf8',
  );
}

function bangkokDateTime(date: Date): string {
  const { date: day } = bangkokParts(date);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return `${day} ${time}`;
}

/** RFC 4180 cell with spreadsheet formula-injection protection. */
function csvCell(value: string): string {
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
