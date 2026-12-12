import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'minio';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { backupDumpFileName, backupFolderName } from '../common/backup-folder';
import { PrismaService } from '../prisma/prisma.service';
import {
  BackupObjectLayout,
  type LayoutItem,
  type LayoutPatient,
} from './backup-object-layout';
import type {
  BackupArtifactResult,
  BackupExecutionResult,
  BackupRunner,
} from './backup-runner';

interface ManifestEntry {
  /** The storage key a restore puts the file back under. */
  key: string;
  /** Where the file is in objects/: a readable name (older backups: the key). */
  file: string;
  sizeBytes: number | null;
  etag: string | null;
  sha256: string | null;
  status: 'completed' | 'failed';
}

@Injectable()
export class BackupRunnerService implements BackupRunner {
  private readonly logger = new Logger(BackupRunnerService.name);
  private readonly backupDirectory: string;
  private readonly databaseUrl: URL;
  private readonly objectClient: Client;
  private readonly bucket: string;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.backupDirectory = resolve(
      config.get<string>('BACKUP_DIR') ?? '/backups',
    );
    this.databaseUrl = new URL(config.getOrThrow<string>('DATABASE_URL'));
    const endpoint = new URL(config.getOrThrow<string>('MINIO_ENDPOINT'));
    this.objectClient = new Client({
      endPoint: endpoint.hostname.replace(/^\[|\]$/g, ''),
      port: endpoint.port
        ? Number(endpoint.port)
        : endpoint.protocol === 'https:'
          ? 443
          : 80,
      useSSL: endpoint.protocol === 'https:',
      accessKey: config.getOrThrow<string>('MINIO_ACCESS_KEY'),
      secretKey: config.getOrThrow<string>('MINIO_SECRET_KEY'),
      region: config.get<string>('MINIO_REGION') ?? 'us-east-1',
    });
    this.bucket = config.getOrThrow<string>('MINIO_BUCKET');
  }

  async run(runId: string, startedAt: Date): Promise<BackupExecutionResult> {
    if (!/^[0-9a-f-]{36}$/i.test(runId)) {
      throw new Error('Invalid backup run ID.');
    }
    // Readable, date-sorted folder name; validates the ID and time too.
    const folderName = backupFolderName(runId, startedAt);
    const dumpFileName = backupDumpFileName(folderName);
    await mkdir(this.backupDirectory, { recursive: true, mode: 0o700 });
    const temporaryDirectory = join(this.backupDirectory, '.tmp', runId);
    await mkdir(temporaryDirectory, { recursive: true, mode: 0o700 });

    try {
      const artifacts = await Promise.all([
        this.createDatabaseArtifact(temporaryDirectory, dumpFileName),
        this.createPhotoStorageArtifact(temporaryDirectory),
      ]);
      const database = artifacts.find((item) => item.component === 'database');
      const photos = artifacts.find(
        (item) => item.component === 'photo_storage',
      );
      if (
        database?.status === 'completed' &&
        photos?.status === 'completed' &&
        database.checksum &&
        database.sizeBytes !== null
      ) {
        const path = join(temporaryDirectory, 'manifest.json');
        const previousSize = BigInt((await stat(path)).size);
        const manifest: unknown = JSON.parse(await readFile(path, 'utf8'));
        if (typeof manifest !== 'object' || manifest === null) {
          throw new Error('Invalid manifest.');
        }
        await writeFile(
          path,
          JSON.stringify({
            ...manifest,
            database: {
              file: dumpFileName,
              sizeBytes: database.sizeBytes.toString(),
              sha256: database.checksum,
            },
          }),
          { mode: 0o600 },
        );
        const updated = await this.fileMetadata(path);
        photos.sizeBytes =
          (photos.sizeBytes ?? 0n) - previousSize + updated.sizeBytes;
        photos.checksum = updated.checksum;
      }
      const completedCount = artifacts.filter(
        ({ status }) => status === 'completed',
      ).length;
      const status: BackupExecutionResult['status'] =
        completedCount === artifacts.length
          ? 'completed'
          : completedCount === 0
            ? 'failed'
            : 'partially_failed';
      const outputPrefix =
        status === 'completed' ? folderName : `.incomplete/${folderName}`;

      if (completedCount === 0) {
        await rm(temporaryDirectory, { recursive: true, force: true });
      } else {
        const publishedDirectory = join(this.backupDirectory, outputPrefix);
        await mkdir(dirname(publishedDirectory), {
          recursive: true,
          mode: 0o700,
        });
        await rename(temporaryDirectory, publishedDirectory);
      }

      const finalizedArtifacts = artifacts.map((artifact) => ({
        ...artifact,
        storageLocation: artifact.storageLocation
          ? join(outputPrefix, artifact.storageLocation).split(sep).join('/')
          : null,
      }));
      const errors = finalizedArtifacts
        .filter((artifact) => artifact.errorSummary)
        .map((artifact) => artifact.errorSummary);
      return {
        status,
        artifacts: finalizedArtifacts,
        totalSizeBytes: finalizedArtifacts.reduce(
          (total, artifact) =>
            total +
            (artifact.status === 'completed' ? (artifact.sizeBytes ?? 0n) : 0n),
          0n,
        ),
        errorSummary: errors.length ? errors.join(' ') : null,
      };
    } catch {
      await rm(temporaryDirectory, { recursive: true, force: true });
      throw new Error('Backup output could not be finalized.');
    }
  }

  private async createDatabaseArtifact(
    directory: string,
    fileName: string,
  ): Promise<BackupArtifactResult> {
    const filePath = join(directory, fileName);
    try {
      await this.dumpDatabase(filePath);
      const { sizeBytes, checksum } = await this.fileMetadata(filePath);
      return {
        component: 'database',
        status: 'completed',
        storageLocation: fileName,
        sizeBytes,
        checksum,
        errorSummary: null,
      };
    } catch {
      return {
        component: 'database',
        status: 'failed',
        storageLocation: null,
        sizeBytes: null,
        checksum: null,
        errorSummary: 'Database dump failed.',
      };
    }
  }

  private async dumpDatabase(filePath: string): Promise<void> {
    const database = decodeURIComponent(this.databaseUrl.pathname.slice(1));
    const username = decodeURIComponent(this.databaseUrl.username);
    const password = decodeURIComponent(this.databaseUrl.password);
    if (!database || !username) throw new Error('Invalid database URL.');

    const args = [
      '-Fc',
      '--no-owner',
      '--no-acl',
      '--no-password',
      '--host',
      this.databaseUrl.hostname.replace(/^\[|\]$/g, ''),
      '--port',
      this.databaseUrl.port || '5432',
      '--username',
      username,
      '--dbname',
      database,
    ];
    const childEnvironment: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      PGPASSWORD: password,
    };
    const sslEnvironment: Record<string, string> = {
      sslmode: 'PGSSLMODE',
      sslrootcert: 'PGSSLROOTCERT',
      sslcert: 'PGSSLCERT',
      sslkey: 'PGSSLKEY',
      connect_timeout: 'PGCONNECT_TIMEOUT',
      application_name: 'PGAPPNAME',
    };
    for (const [parameter, environmentName] of Object.entries(sslEnvironment)) {
      const value = this.databaseUrl.searchParams.get(parameter);
      if (value) childEnvironment[environmentName] = value;
    }

    const processHandle = spawn('pg_dump', args, {
      env: childEnvironment,
      shell: false,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const exitCode = new Promise<number>((resolveExit, rejectExit) => {
      processHandle.once('error', rejectExit);
      processHandle.once('close', (code) => resolveExit(code ?? 1));
    });
    await pipeline(
      processHandle.stdout,
      createWriteStream(filePath, { flags: 'wx', mode: 0o600 }),
    );
    if ((await exitCode) !== 0) throw new Error('pg_dump failed.');
  }

  /** Readable names for objects/; null (use storage keys) if they cannot be read. */
  private async objectLayout(): Promise<BackupObjectLayout | null> {
    try {
      const patients = await this.prisma.$queryRaw<
        Array<{
          hospital_id: string;
          hospital_name: string;
          hospital_deleted: boolean;
          patient_id: string;
          patient_hn: string;
          patient_deleted: boolean;
        }>
      >`
        SELECT h.id AS hospital_id, h.name_en AS hospital_name,
               h.deleted_at IS NOT NULL AS hospital_deleted,
               p.id AS patient_id, p.patient_hn,
               p.deleted_at IS NOT NULL AS patient_deleted
        FROM patients p JOIN hospitals h ON h.id = p.hospital_id
      `;
      const items = await this.prisma.$queryRaw<
        Array<{
          key: string;
          kind: LayoutItem['kind'];
          variant: LayoutItem['variant'];
          id: string;
          hospital_id: string;
          patient_id: string;
          item_deleted: boolean;
          taken_at: Date;
          area: string | null;
          digit: number | null;
          mode: string | null;
          file_name: string | null;
        }>
      >`
        SELECT files.key, 'photo' AS kind, files.variant, id::text, hospital_id,
               patient_id, deleted_at IS NOT NULL AS item_deleted, taken_at,
               area, digit::int AS digit, mode, file_name
        FROM photos
        CROSS JOIN LATERAL (VALUES
          (original_file_key, 'original'),
          (display_file_key, 'display'),
          (thumbnail_file_key, 'thumbnail')
        ) AS files(key, variant)
        WHERE files.key IS NOT NULL
        UNION ALL
        SELECT files.key, 'profile', files.variant, id::text, hospital_id,
               patient_id, deleted_at IS NOT NULL, uploaded_at, NULL, NULL, NULL,
               NULL
        FROM patient_photos
        CROSS JOIN LATERAL (VALUES
          (file_key, 'original'),
          (regexp_replace(file_key, '\.[^./]*$', '') || '.thumbnail.jpg', 'thumbnail')
        ) AS files(key, variant)
        UNION ALL
        SELECT signature_file_key, 'consent', 'original', id::text, hospital_id,
               patient_id, false, consented_at, NULL, NULL, NULL, NULL
        FROM patient_consents WHERE signature_file_key IS NOT NULL
      `;
      return new BackupObjectLayout(
        patients.map((row): LayoutPatient => ({
          hospitalId: row.hospital_id,
          hospitalName: row.hospital_name,
          hospitalDeleted: row.hospital_deleted,
          patientId: row.patient_id,
          patientHn: row.patient_hn,
          patientDeleted: row.patient_deleted,
        })),
        items.map((row): LayoutItem => ({
          key: row.key,
          kind: row.kind,
          variant: row.variant,
          id: row.id,
          hospitalId: row.hospital_id,
          patientId: row.patient_id,
          itemDeleted: row.item_deleted,
          takenAt: row.taken_at,
          area: row.area,
          digit: row.digit,
          mode: row.mode,
          fileName: row.file_name,
        })),
      );
    } catch {
      this.logger.warn(
        'Readable backup file names are unavailable; storage keys are used.',
      );
      return null;
    }
  }

  private async createPhotoStorageArtifact(
    directory: string,
  ): Promise<BackupArtifactResult> {
    const objectDirectory = join(directory, 'objects');
    await mkdir(objectDirectory, { recursive: true, mode: 0o700 });
    const entries: ManifestEntry[] = [];
    let copiedCount = 0;
    let failedCount = 0;
    let copiedSize = 0n;
    let listingFailed = false;
    const layout = await this.objectLayout();

    try {
      try {
        const objects: AsyncIterable<unknown> = this.objectClient.listObjectsV2(
          this.bucket,
          '',
          true,
        );
        for await (const listedObject of objects) {
          const object = readListedObject(listedObject);
          const key = object.name ?? '';
          if (!key) {
            failedCount += 1;
            entries.push({
              key,
              file: key,
              sizeBytes: object.sizeBytes,
              etag: object.etag,
              sha256: null,
              status: 'failed',
            });
            continue;
          }
          let file = key;
          try {
            // The key must be a safe relative path too: a restore writes to it.
            this.objectPath(objectDirectory, key);
            file = layout?.pathFor(key) ?? key;
            const target = this.objectPath(objectDirectory, file);
            await mkdir(resolve(target, '..'), {
              recursive: true,
              mode: 0o700,
            });
            const source = await this.objectClient.getObject(this.bucket, key);
            await pipeline(
              source,
              createWriteStream(target, { flags: 'wx', mode: 0o600 }),
            );
            const metadata = await this.fileMetadata(target);
            if (
              object.sizeBytes !== null &&
              metadata.sizeBytes !== BigInt(object.sizeBytes)
            ) {
              throw new Error('Object size mismatch.');
            }
            copiedCount += 1;
            copiedSize += metadata.sizeBytes;
            entries.push({
              key,
              file,
              sizeBytes: Number(metadata.sizeBytes),
              etag: object.etag,
              sha256: metadata.checksum,
              status: 'completed',
            });
          } catch {
            failedCount += 1;
            entries.push({
              key,
              file,
              sizeBytes: object.sizeBytes,
              etag: object.etag,
              sha256: null,
              status: 'failed',
            });
          }
        }
      } catch {
        listingFailed = true;
        failedCount += 1;
      }

      const manifestPath = join(directory, 'manifest.json');
      const manifest = JSON.stringify({
        objects: entries,
        copiedCount,
        failedCount,
        listingFailed,
      });
      await writeFile(manifestPath, manifest, { flag: 'wx', mode: 0o600 });
      const { sizeBytes, checksum } = await this.fileMetadata(manifestPath);
      const succeeded = failedCount === 0 && !listingFailed;
      return {
        component: 'photo_storage',
        status: succeeded ? 'completed' : 'failed',
        storageLocation: 'objects',
        sizeBytes: copiedSize + sizeBytes,
        checksum,
        errorSummary: succeeded
          ? null
          : `Photo storage backup failed: ${failedCount} object or listing operation(s) failed.`,
      };
    } catch {
      return {
        component: 'photo_storage',
        status: 'failed',
        storageLocation: null,
        sizeBytes: null,
        checksum: null,
        errorSummary: 'Photo storage backup could not be finalized.',
      };
    }
  }

  private objectPath(root: string, key: string): string {
    const segments = key.split('/');
    if (
      isAbsolute(key) ||
      key.includes('\\') ||
      segments.some(
        (segment) => !segment || segment === '.' || segment === '..',
      )
    ) {
      throw new Error('Invalid object key.');
    }
    const target = resolve(root, key);
    const pathFromRoot = relative(root, target);
    if (
      !pathFromRoot ||
      pathFromRoot === '..' ||
      pathFromRoot.startsWith(`..${sep}`)
    ) {
      throw new Error('Invalid object key.');
    }
    return target;
  }

  private async fileMetadata(
    filePath: string,
  ): Promise<{ sizeBytes: bigint; checksum: string }> {
    const hash = createHash('sha256');
    await pipeline(createReadStream(filePath), hash);
    return {
      sizeBytes: BigInt((await stat(filePath)).size),
      checksum: hash.digest('hex'),
    };
  }
}

function readListedObject(value: unknown): {
  name: string | null;
  sizeBytes: number | null;
  etag: string | null;
} {
  if (typeof value !== 'object' || value === null) {
    return { name: null, sizeBytes: null, etag: null };
  }
  const name: unknown = Reflect.get(value, 'name');
  const size: unknown = Reflect.get(value, 'size');
  const etag: unknown = Reflect.get(value, 'etag');
  return {
    name: typeof name === 'string' ? name : null,
    sizeBytes: typeof size === 'number' ? size : null,
    etag: typeof etag === 'string' ? etag : null,
  };
}
