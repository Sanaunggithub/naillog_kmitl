import { PrismaClient } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { BackupRunnerService } from '../src/backup/backup-runner.service';

const exec = promisify(execFile);
const realTest = process.env.BACKUP_VERIFY_E2E === 'true' ? it : it.skip;

describe('Backup restore verification (FR-SAB-05)', () => {
  realTest(
    'verifies files produced by the real backup runner',
    async () => {
      const url = new URL(process.env.TEST_DATABASE_URL!);
      const prisma = new PrismaClient({
        datasources: { db: { url: url.toString() } },
      });
      const root = await mkdtemp(join(tmpdir(), 'naillog-real-verify-'));
      const user = await prisma.user.create({
        data: { firstName: 'Real', lastName: 'Verify', passwordHash: 'unused' },
      });
      const id = randomUUID();
      try {
        await prisma.backupRun.create({
          data: {
            id,
            backupType: 'full',
            triggerType: 'on_demand',
            retentionClass: 'daily',
            status: 'running',
            startedBy: user.id,
          },
        });
        const runner = new BackupRunnerService(
          new ConfigService({
            DATABASE_URL: url.toString(),
            BACKUP_DIR: root,
            MINIO_ENDPOINT: process.env.MINIO_ENDPOINT,
            MINIO_ACCESS_KEY: process.env.MINIO_ACCESS_KEY,
            MINIO_SECRET_KEY: process.env.MINIO_SECRET_KEY,
            MINIO_BUCKET: process.env.MINIO_BUCKET,
          }),
          // Only $queryRaw is used, for the readable photos/ view.
          prisma as unknown as PrismaService,
        );
        const result = await runner.run(id, new Date());
        expect(result.status).toBe('completed');
        // New runs use a readable timestamped folder and a dump named after it
        // (verify also accepts old run-ID folders with database.dump, tested below).
        expect(result.artifacts.map((a) => a.storageLocation).sort()).toEqual([
          expect.stringMatching(
            new RegExp(
              `^(\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}_${id.slice(0, 8)})/naillog-db_\\1\\.dump$`,
            ),
          ),
          expect.stringMatching(
            new RegExp(
              `^\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}_${id.slice(0, 8)}/objects$`,
            ),
          ),
        ]);
        await prisma.backupArtifact.createMany({
          data: result.artifacts.map((artifact) => ({
            backupRunId: id,
            component: artifact.component,
            status: artifact.status,
            storageLocation: artifact.storageLocation,
            checksum: artifact.checksum,
            sizeBytes: artifact.sizeBytes,
          })),
        });
        await prisma.backupRun.update({
          where: { id },
          data: { status: 'completed', completedAt: new Date() },
        });
        const verified = await exec('npm', ['run', 'backup:verify', '--', id], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            DATABASE_URL: url.toString(),
            BACKUP_DIR: root,
          },
          timeout: 60_000,
        });
        expect(verified.stdout).toContain('Backup verification succeeded.');
      } finally {
        await prisma.backupArtifact.deleteMany({ where: { backupRunId: id } });
        await prisma.backupRun.deleteMany({ where: { id } });
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
        await rm(root, { recursive: true, force: true });
      }
    },
    90_000,
  );

  realTest(
    'restores into a temporary database and rejects corrupted files',
    async () => {
      const url = new URL(process.env.TEST_DATABASE_URL!);
      const prisma = new PrismaClient({
        datasources: { db: { url: url.toString() } },
      });
      const root = await mkdtemp(join(tmpdir(), 'naillog-verify-e2e-'));
      const id = randomUUID();
      const dir = join(root, id);
      const user = await prisma.user.create({
        data: { firstName: 'Verify', lastName: 'Test', passwordHash: 'unused' },
      });
      const sha = (data: Buffer) =>
        createHash('sha256').update(data).digest('hex');
      const env = {
        ...process.env,
        DATABASE_URL: url.toString(),
        BACKUP_DIR: root,
        PGPASSWORD: decodeURIComponent(url.password),
      };
      try {
        await mkdir(join(dir, 'objects'), { recursive: true });
        await exec(
          'pg_dump',
          [
            '-Fc',
            '--no-owner',
            '--no-acl',
            '--no-password',
            '--host',
            url.hostname,
            '--port',
            url.port || '5432',
            '--username',
            decodeURIComponent(url.username),
            '--dbname',
            decodeURIComponent(url.pathname.slice(1)),
            '--file',
            join(dir, 'database.dump'),
          ],
          { env },
        );
        const dump = await readFile(join(dir, 'database.dump'));
        const object = Buffer.from('backup verification object');
        await writeFile(join(dir, 'objects', 'photo'), object);
        const manifest = Buffer.from(
          JSON.stringify({
            database: {
              file: 'database.dump',
              sizeBytes: String(dump.length),
              sha256: sha(dump),
            },
            objects: [
              {
                key: 'photo',
                sizeBytes: object.length,
                sha256: sha(object),
                etag: null,
                status: 'completed',
              },
            ],
            copiedCount: 1,
            failedCount: 0,
            listingFailed: false,
          }),
        );
        await writeFile(join(dir, 'manifest.json'), manifest);
        await prisma.backupRun.create({
          data: {
            id,
            backupType: 'full',
            triggerType: 'on_demand',
            retentionClass: 'daily',
            status: 'completed',
            startedBy: user.id,
            startedAt: new Date(),
            completedAt: new Date(),
            artifacts: {
              create: [
                {
                  component: 'database',
                  status: 'completed',
                  storageLocation: `${id}/database.dump`,
                  sizeBytes: BigInt(
                    (await stat(join(dir, 'database.dump'))).size,
                  ),
                  checksum: sha(dump),
                },
                {
                  component: 'photo_storage',
                  status: 'completed',
                  storageLocation: `${id}/objects`,
                  sizeBytes: BigInt(manifest.length + object.length),
                  checksum: sha(manifest),
                },
              ],
            },
          },
        });
        const databasesBefore = await prisma.$queryRaw<
          Array<{ datname: string }>
        >`
        SELECT datname FROM pg_database WHERE datname LIKE 'naillog\\_restore\\_check\\_%' ESCAPE '\\' ORDER BY datname
      `;
        const result = await exec('npm', ['run', 'backup:verify', '--', id], {
          cwd: process.cwd(),
          env,
          timeout: 60_000,
        });
        expect(result.stdout).toMatch(
          /patients: \d+\nphotos: \d+\naudit_logs: \d+/,
        );
        expect(result.stdout).toContain('Backup verification succeeded.');
        await writeFile(join(dir, 'objects', 'extra'), 'unexpected');
        await expect(
          exec('npm', ['run', 'backup:verify', '--', id], {
            cwd: process.cwd(),
            env,
            timeout: 60_000,
          }),
        ).rejects.toThrow();
        await rm(join(dir, 'objects', 'extra'));
        await writeFile(
          join(dir, 'objects', 'photo'),
          Buffer.from('backup verification corrupt'),
        );
        await expect(
          exec('npm', ['run', 'backup:verify', '--', id], {
            cwd: process.cwd(),
            env,
            timeout: 60_000,
          }),
        ).rejects.toThrow();
        await writeFile(join(dir, 'objects', 'photo'), object);
        const badDump = Buffer.from('not a PostgreSQL archive');
        await writeFile(join(dir, 'database.dump'), badDump);
        const badManifest = Buffer.from(
          JSON.stringify({
            database: {
              file: 'database.dump',
              sizeBytes: String(badDump.length),
              sha256: sha(badDump),
            },
            objects: [
              {
                key: 'photo',
                sizeBytes: object.length,
                sha256: sha(object),
                etag: null,
                status: 'completed',
              },
            ],
            copiedCount: 1,
            failedCount: 0,
            listingFailed: false,
          }),
        );
        await writeFile(join(dir, 'manifest.json'), badManifest);
        await prisma.backupArtifact.update({
          where: {
            backupRunId_component: { backupRunId: id, component: 'database' },
          },
          data: { checksum: sha(badDump), sizeBytes: BigInt(badDump.length) },
        });
        await prisma.backupArtifact.update({
          where: {
            backupRunId_component: {
              backupRunId: id,
              component: 'photo_storage',
            },
          },
          data: {
            checksum: sha(badManifest),
            sizeBytes: BigInt(badManifest.length + object.length),
          },
        });
        await expect(
          exec('npm', ['run', 'backup:verify', '--', id], {
            cwd: process.cwd(),
            env,
            timeout: 60_000,
          }),
        ).rejects.toThrow();
        const databasesAfter = await prisma.$queryRaw<
          Array<{ datname: string }>
        >`
        SELECT datname FROM pg_database WHERE datname LIKE 'naillog\\_restore\\_check\\_%' ESCAPE '\\' ORDER BY datname
      `;
        expect(databasesAfter).toEqual(databasesBefore);
      } finally {
        await prisma.backupArtifact.deleteMany({ where: { backupRunId: id } });
        await prisma.backupRun.deleteMany({ where: { id } });
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
        await rm(root, { recursive: true, force: true });
      }
    },
    90_000,
  );
});
