import { PrismaClient } from '@prisma/client';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import {
  backupRunFolder,
  isBackupDumpFileName,
  isBackupRunId,
} from '../src/common/backup-folder';

type Manifest = {
  database: { file: string; sizeBytes: string; sha256: string };
  objects: Array<{
    key: string;
    /** Readable path in objects/; absent in older backups, where it is the key. */
    file?: string;
    sizeBytes: number;
    sha256: string;
    status: string;
  }>;
  copiedCount: number;
  failedCount: number;
  listingFailed: boolean;
};

async function checksum(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

async function inside(root: string, path: string): Promise<string> {
  const actual = await realpath(path);
  const part = relative(root, actual);
  if (
    actual !== path ||
    !part ||
    isAbsolute(part) ||
    part === '..' ||
    part.startsWith(`..${sep}`)
  ) {
    throw new Error('Backup path escapes its directory.');
  }
  return actual;
}

async function verifyFiles(
  root: string,
  runId: string,
  artifacts: Array<{
    component: string;
    status: string;
    storageLocation: string | null;
    checksum: string | null;
    sizeBytes: bigint | null;
  }>,
): Promise<string> {
  const database = artifacts.find((item) => item.component === 'database');
  const photos = artifacts.find((item) => item.component === 'photo_storage');
  // Old runs use the run ID as the folder; newer ones a timestamped name.
  const folder = backupRunFolder(
    runId,
    artifacts.map((item) => item.storageLocation),
  );
  const directory = await inside(root, join(root, folder));
  // Newer dumps are named after the folder; older ones are "database.dump".
  const dumpFile = database?.storageLocation?.slice(folder.length + 1) ?? '';
  if (
    artifacts.length !== 2 ||
    !database ||
    !photos ||
    database.status !== 'completed' ||
    photos.status !== 'completed' ||
    !isBackupDumpFileName(dumpFile, folder) ||
    database.storageLocation !== `${folder}/${dumpFile}` ||
    photos.storageLocation !== `${folder}/objects` ||
    !database.checksum ||
    !photos.checksum ||
    database.sizeBytes === null ||
    photos.sizeBytes === null
  ) {
    throw new Error('Backup artifact metadata is incomplete or invalid.');
  }
  const dump = await inside(directory, join(directory, dumpFile));
  const manifestPath = await inside(
    directory,
    join(directory, 'manifest.json'),
  );
  const objectsRoot = await inside(directory, join(directory, 'objects'));
  if (
    (await checksum(dump)) !== database.checksum ||
    BigInt((await stat(dump)).size) !== database.sizeBytes ||
    (await checksum(manifestPath)) !== photos.checksum
  ) {
    throw new Error('Database or manifest checksum mismatch.');
  }
  const manifest: Manifest = JSON.parse(
    await readFile(manifestPath, 'utf8'),
  ) as Manifest;
  if (
    !Array.isArray(manifest.objects) ||
    manifest.failedCount !== 0 ||
    manifest.listingFailed !== false ||
    manifest.copiedCount !== manifest.objects.length ||
    manifest.database?.file !== dumpFile ||
    manifest.database?.sizeBytes !== database.sizeBytes.toString() ||
    manifest.database?.sha256 !== database.checksum
  ) {
    throw new Error('Backup manifest is invalid or incomplete.');
  }
  let totalSize = BigInt((await stat(manifestPath)).size);
  const safePath = (value: unknown): value is string =>
    typeof value === 'string' &&
    !!value &&
    !isAbsolute(value) &&
    !value.includes('\\') &&
    !value.split('/').some((part) => !part || part === '.' || part === '..');
  const keys = new Set<string>();
  const files = new Set<string>();
  for (const object of manifest.objects) {
    const objectFile = object.file ?? object.key;
    if (
      !safePath(object.key) ||
      !safePath(objectFile) ||
      keys.has(object.key) ||
      files.has(objectFile) ||
      object.status !== 'completed' ||
      !Number.isSafeInteger(object.sizeBytes) ||
      object.sizeBytes < 0 ||
      typeof object.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(object.sha256)
    ) {
      throw new Error(
        'Backup manifest has an invalid object entry or missing SHA-256.',
      );
    }
    keys.add(object.key);
    files.add(objectFile);
    const file = await inside(objectsRoot, join(objectsRoot, objectFile));
    if (
      (await stat(file)).size !== object.sizeBytes ||
      (await checksum(file)) !== object.sha256
    ) {
      throw new Error('Backup object checksum or size mismatch.');
    }
    totalSize += BigInt(object.sizeBytes);
  }
  if (totalSize !== photos.sizeBytes)
    throw new Error('Photo artifact size mismatch.');
  async function checkInventory(directory: string, prefix = ''): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      // Finder writes these when a folder is opened; they are never restored.
      if (entry.name === '.DS_Store' || entry.name.startsWith('._')) continue;
      if (entry.isDirectory()) {
        await checkInventory(join(directory, entry.name), path);
      } else if (!entry.isFile() || !files.has(path)) {
        throw new Error('Backup object inventory does not match the manifest.');
      }
    }
  }
  await checkInventory(objectsRoot);
  return dump;
}

async function restore(dump: string, url: URL, name: string): Promise<void> {
  const environment: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    PGPASSWORD: decodeURIComponent(url.password),
  };
  for (const [parameter, variable] of Object.entries({
    sslmode: 'PGSSLMODE',
    sslrootcert: 'PGSSLROOTCERT',
    sslcert: 'PGSSLCERT',
    sslkey: 'PGSSLKEY',
    connect_timeout: 'PGCONNECT_TIMEOUT',
  })) {
    const value = url.searchParams.get(parameter);
    if (value) environment[variable] = value;
  }
  await new Promise<void>((resolveExit, rejectExit) => {
    const child = spawn(
      'pg_restore',
      [
        '--exit-on-error',
        '--no-owner',
        '--no-acl',
        '--no-password',
        '--host',
        url.hostname.replace(/^\[|\]$/g, ''),
        '--port',
        url.port || '5432',
        '--username',
        decodeURIComponent(url.username),
        '--dbname',
        name,
        dump,
      ],
      {
        env: environment,
        stdio: ['ignore', 'ignore', 'inherit'],
        shell: false,
      },
    );
    child.once('error', rejectExit);
    child.once('close', (code) =>
      code === 0 ? resolveExit() : rejectExit(new Error('pg_restore failed.')),
    );
  });
}

async function main(): Promise<void> {
  const runId = process.argv[2];
  if (process.argv.length !== 3 || !runId || !isBackupRunId(runId)) {
    throw new Error('Usage: npm run backup:verify -- <runId>');
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const url = new URL(process.env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.username) {
    throw new Error('Invalid DATABASE_URL.');
  }
  const source = new PrismaClient({
    datasources: { db: { url: url.toString() } },
  });
  try {
    const run = await source.backupRun.findUnique({
      where: { id: runId },
      include: { artifacts: true },
    });
    if (!run || run.status !== 'completed' || run.expiresAt !== null) {
      throw new Error('Backup is missing, incomplete, or expired.');
    }
    const root = await realpath(resolve(process.env.BACKUP_DIR ?? '/backups'));
    const dump = await verifyFiles(root, runId, run.artifacts);
    const databaseName = `naillog_restore_check_${randomUUID().replace(/-/g, '')}`;
    const adminUrl = new URL(url);
    adminUrl.pathname = '/postgres';
    const admin = new PrismaClient({
      datasources: { db: { url: adminUrl.toString() } },
    });
    let created = false;
    try {
      await admin.$executeRawUnsafe(
        `CREATE DATABASE "${databaseName}" TEMPLATE template0`,
      );
      created = true;
      await restore(dump, url, databaseName);
      const restoredUrl = new URL(url);
      restoredUrl.pathname = `/${databaseName}`;
      const restored = new PrismaClient({
        datasources: { db: { url: restoredUrl.toString() } },
      });
      try {
        const rows = await restored.$queryRaw<
          Array<{ patients: bigint; photos: bigint; audit_logs: bigint }>
        >`SELECT (SELECT count(*) FROM patients) AS patients,
                 (SELECT count(*) FROM photos) AS photos,
                 (SELECT count(*) FROM audit_logs) AS audit_logs`;
        console.log(
          `patients: ${rows[0].patients}\nphotos: ${rows[0].photos}\naudit_logs: ${rows[0].audit_logs}`,
        );
      } finally {
        await restored.$disconnect();
      }
    } finally {
      try {
        if (created) {
          await admin.$executeRawUnsafe(`DROP DATABASE "${databaseName}"`);
        }
      } finally {
        await admin.$disconnect();
      }
    }
    console.log('Backup verification succeeded.');
  } finally {
    await source.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    'Backup verification failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exitCode = 1;
});
