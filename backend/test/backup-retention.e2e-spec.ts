import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID, createHash } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { BACKUP_RUNNER } from '../src/backup/backup-runner';
import { backupFolderName } from '../src/common/backup-folder';
import { BackupRetentionService } from '../src/backup/backup-retention.service';
import { BackupService } from '../src/backup/backup.service';
import { AuditService } from '../src/audit/audit.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { FakeBackupRunner } from './fake-backup-runner';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1/system-admin/backups';
type Agent = ReturnType<typeof request.agent>;

describe('Backup retention (FR-SAB-04)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Agent;
  let doctor: Agent;
  let hospitalAdmin: Agent;
  let adminId: string;
  let hospitalId: string;
  let directory: string;
  let outside: string;
  let previousDirectory: string | undefined;
  const users: string[] = [];
  const sessions: string[] = [];
  const runs: string[] = [];

  async function createUser(
    role: 'system_admin' | 'hospital_admin' | 'doctor',
  ) {
    const user = await prisma.user.create({
      data: { firstName: 'Retention', lastName: role, passwordHash: 'unused' },
    });
    users.push(user.id);
    const email = await prisma.userEmailAddress.create({
      data: { userId: user.id, email: `${randomUUID()}@naillog.test` },
    });
    if (role === 'system_admin') {
      await prisma.systemAdminGrant.create({
        data: { userId: user.id, emailAddressId: email.id, grantedBy: user.id },
      });
    } else {
      const membership = await prisma.hospitalMembership.create({
        data: { userId: user.id, hospitalId, emailAddressId: email.id },
      });
      await prisma.membershipRole.create({
        data: { membershipId: membership.id, role, grantedBy: adminId },
      });
    }
    return user.id;
  }

  async function agent(
    userId: string,
    role: 'system_admin' | 'hospital_admin' | 'doctor',
  ): Promise<Agent> {
    const sessionId = randomUUID();
    sessions.push(sessionId);
    await prisma.userSession.create({
      data: {
        id: sessionId,
        userId,
        interface:
          role === 'system_admin'
            ? 'system_admin_web'
            : role === 'hospital_admin'
              ? 'hospital_admin_web'
              : 'app',
        currentRole: role === 'system_admin' ? null : role,
        currentHospitalId: role === 'system_admin' ? null : hospitalId,
        refreshTokenHash: createHash('sha256')
          .update(randomUUID())
          .digest('hex'),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    const token = await app
      .get(JwtService)
      .signAsync({ sub: userId, sid: sessionId });
    const result = request.agent(app.getHttpServer());
    result.jar.setCookie(
      `naillog_access_token=${token}; Path=/; HttpOnly`,
      '127.0.0.1',
      '/',
    );
    return result;
  }

  async function fixture(
    retentionClass: 'daily' | 'monthly',
    daysAgo: number,
    status: 'completed' | 'running' = 'completed',
    location?: string,
    // Defaults to the old run-ID folder; pass backupFolderName for the new naming.
    folderFor: (id: string, startedAt: Date) => string = (id) => id,
  ) {
    const id = randomUUID();
    const date = new Date(Date.now() - daysAgo * 86_400_000);
    const folder = folderFor(id, date);
    await prisma.backupRun.create({
      data: {
        id,
        backupType: 'full',
        triggerType: 'on_demand',
        retentionClass,
        status,
        startedBy: adminId,
        startedAt: date,
        completedAt: status === 'completed' ? date : null,
        artifacts: {
          create: {
            component: 'database',
            status: status === 'completed' ? 'completed' : 'running',
            storageLocation: location ?? `${folder}/database.dump`,
          },
        },
      },
    });
    runs.push(id);
    await mkdir(join(directory, folder));
    await writeFile(join(directory, folder, 'database.dump'), 'fixture');
    return id;
  }

  async function waitFor(
    runId: string,
    field: 'status' | 'expiresAt',
    expected: string | boolean,
  ) {
    for (let attempt = 0; attempt < 160; attempt++) {
      const run = await prisma.backupRun.findUniqueOrThrow({
        where: { id: runId },
      });
      const value = field === 'expiresAt' ? run.expiresAt !== null : run.status;
      if (value === expected) return run;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('Backup did not reach expected state.');
  }

  beforeAll(async () => {
    const preflight = new PrismaClient({
      datasources: { db: { url: process.env.TEST_DATABASE_URL } },
    });
    try {
      if (
        (await preflight.backupRun.count()) !== 0 ||
        (await preflight.backupRetentionPolicy.count()) !== 0
      ) {
        throw new Error(
          'Retention E2E requires a dedicated test database without backup runs or retention policies.',
        );
      }
    } finally {
      await preflight.$disconnect();
    }
    directory = await mkdtemp(join(tmpdir(), 'naillog-retention-'));
    outside = await mkdtemp(join(tmpdir(), 'naillog-retention-outside-'));
    previousDirectory = process.env.BACKUP_DIR;
    process.env.BACKUP_DIR = directory;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .overrideProvider(BACKUP_RUNNER)
      .useValue(new FakeBackupRunner())
      .overrideProvider(BackupRetentionService)
      .useFactory({
        factory: (db: PrismaService, audit: AuditService) =>
          new BackupRetentionService(
            db,
            audit,
            new ConfigService({ BACKUP_DIR: directory }),
          ),
        inject: [PrismaService, AuditService],
      })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    adminId = await createUser('system_admin');
    const hospital = await prisma.hospital.create({
      data: {
        nameEn: `Retention ${randomUUID()}`,
        address: 'test',
        phoneNumber: '123',
        createdBy: adminId,
      },
    });
    hospitalId = hospital.id;
    const doctorId = await createUser('doctor');
    const hospitalAdminId = await createUser('hospital_admin');
    admin = await agent(adminId, 'system_admin');
    doctor = await agent(doctorId, 'doctor');
    hospitalAdmin = await agent(hospitalAdminId, 'hospital_admin');
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.backupArtifact.deleteMany({
        where: { backupRunId: { in: runs } },
      });
      await prisma.backupRun.deleteMany({ where: { id: { in: runs } } });
      await prisma.backupRetentionPolicy.deleteMany({
        where: { updatedBy: { in: users } },
      });
      await prisma.userSession.deleteMany({ where: { id: { in: sessions } } });
      await prisma.membershipRole.deleteMany({
        where: { membership: { userId: { in: users } } },
      });
      await prisma.hospitalMembership.deleteMany({
        where: { userId: { in: users } },
      });
      await prisma.systemAdminGrant.deleteMany({
        where: { userId: { in: users } },
      });
      await prisma.userEmailAddress.deleteMany({
        where: { userId: { in: users } },
      });
      if (hospitalId)
        await prisma.hospital.delete({ where: { id: hospitalId } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
    if (previousDirectory === undefined) delete process.env.BACKUP_DIR;
    else process.env.BACKUP_DIR = previousDirectory;
    if (directory) await rm(directory, { recursive: true, force: true });
    if (outside) await rm(outside, { recursive: true, force: true });
  });

  it('restricts retention settings to system administrators on the system interface', async () => {
    for (const client of [doctor, hospitalAdmin]) {
      await client.get(`${API}/retention`).expect(403);
      await client
        .put(`${API}/retention`)
        .send({ daily: 1, monthly: 1 })
        .expect(403);
    }
  });

  it('returns defaults, validates counts, and audits changes transactionally', async () => {
    const defaults = await admin.get(`${API}/retention`).expect(200);
    expect(defaults.body).toEqual({
      daily: { keepCount: 30, enabled: true },
      monthly: { keepCount: 12, enabled: true },
    });
    for (const body of [
      { daily: 0, monthly: 1 },
      { daily: 1, monthly: 3651 },
      { daily: 1.5, monthly: 1 },
      { daily: '2', monthly: 1 },
      { daily: 1 },
    ])
      await admin.put(`${API}/retention`).send(body).expect(400);
    const updated = await admin
      .put(`${API}/retention`)
      .send({ daily: 2, monthly: 1 })
      .expect(200);
    expect(updated.body).toEqual({
      daily: { keepCount: 2, enabled: true },
      monthly: { keepCount: 1, enabled: true },
    });
    const log = await prisma.auditLog.findFirst({
      where: { userId: adminId, itemType: 'backup', action: 'UPDATED' },
      orderBy: { occurredAt: 'desc' },
    });
    expect(log?.changes).toEqual({
      old: {
        daily: { keepCount: 30, enabled: true },
        monthly: { keepCount: 12, enabled: true },
      },
      new: {
        daily: { keepCount: 2, enabled: true },
        monthly: { keepCount: 1, enabled: true },
      },
    });
    await admin
      .put(`${API}/retention`)
      .send({ daily: 3650, monthly: 3650 })
      .expect(200);
    await admin
      .put(`${API}/retention`)
      .send({ daily: 2, monthly: 1 })
      .expect(200);
    const auditFailure = jest
      .spyOn(app.get(AuditService), 'record')
      .mockRejectedValueOnce(new Error('simulated audit failure'));
    await admin
      .put(`${API}/retention`)
      .send({ daily: 3, monthly: 3 })
      .expect(500);
    auditFailure.mockRestore();
    const afterFailure = await admin.get(`${API}/retention`).expect(200);
    expect(afterFailure.body).toEqual({
      daily: { keepCount: 2, enabled: true },
      monthly: { keepCount: 1, enabled: true },
    });
  });

  it('keeps the newest runs per class and refuses unsafe locations (FR-SAB-04)', async () => {
    // A newer run with a readable timestamped folder is removed the same way.
    const dailyOld = await fixture(
      'daily',
      30,
      'completed',
      undefined,
      backupFolderName,
    );
    const dailyOldFolder = backupFolderName(
      dailyOld,
      (await prisma.backupRun.findUniqueOrThrow({ where: { id: dailyOld } }))
        .startedAt!,
    );
    // A run whose stored location points at another run's folder is refused.
    const otherFolder = backupFolderName(randomUUID(), new Date());
    await mkdir(join(directory, otherFolder));
    await writeFile(join(directory, otherFolder, 'database.dump'), 'other run');
    const mismatched = await fixture(
      'daily',
      95,
      'completed',
      `${otherFolder}/database.dump`,
    );
    const dailyMiddle = await fixture('daily', 20);
    const dailyNew = await fixture('daily', 10);
    const monthlyOld = await fixture('monthly', 60);
    const monthlyNew = await fixture('monthly', 40);
    const unsafe = await fixture(
      'daily',
      90,
      'completed',
      join(outside, 'marker'),
    );
    const running = await fixture('daily', 100, 'running');
    await writeFile(join(outside, 'marker'), 'protected');
    const linkId = await fixture('daily', 80);
    await rm(join(directory, linkId), { recursive: true });
    await symlink(outside, join(directory, linkId));

    await app.get(BackupRetentionService).enforce();
    for (const [id, folder] of [
      [dailyOld, dailyOldFolder],
      [monthlyOld, monthlyOld],
    ]) {
      expect(
        (await prisma.backupRun.findUniqueOrThrow({ where: { id } })).expiresAt,
      ).not.toBeNull();
      await expect(
        readFile(join(directory, folder, 'database.dump')),
      ).rejects.toMatchObject({ code: 'ENOENT' });
    }
    expect(
      await readFile(join(directory, otherFolder, 'database.dump'), 'utf8'),
    ).toBe('other run');
    for (const id of [
      dailyMiddle,
      dailyNew,
      monthlyNew,
      running,
      unsafe,
      linkId,
      mismatched,
    ]) {
      expect(
        (await prisma.backupRun.findUniqueOrThrow({ where: { id } })).expiresAt,
      ).toBeNull();
    }
    expect(await readFile(join(outside, 'marker'), 'utf8')).toBe('protected');
    expect(
      await readFile(join(directory, running, 'database.dump'), 'utf8'),
    ).toBe('fixture');
    await prisma.backupRun.update({
      where: { id: running },
      data: { status: 'failed' },
    });

    const response = await admin.post(API).expect(202);
    const id = (response.body as { id: string }).id;
    runs.push(id);
    await waitFor(id, 'status', 'completed');
    await waitFor(dailyMiddle, 'expiresAt', true);
    expect(
      (await prisma.backupRun.findUniqueOrThrow({ where: { id } })).expiresAt,
    ).toBeNull();
  });

  it('classifies the first successful scheduled run of a Bangkok month as monthly', async () => {
    const failed = await prisma.backupRun.create({
      data: {
        backupType: 'full',
        triggerType: 'scheduled',
        retentionClass: 'daily',
        status: 'failed',
        completedAt: new Date(),
      },
    });
    runs.push(failed.id);
    const service = app.get(BackupService);
    await service['startScheduledRun']();
    const first = await prisma.backupRun.findFirstOrThrow({
      where: { triggerType: 'scheduled', id: { not: failed.id } },
      orderBy: { createdAt: 'desc' },
    });
    runs.push(first.id);
    expect(
      (await waitFor(first.id, 'status', 'completed')).retentionClass,
    ).toBe('monthly');
    await prisma.backupRun.update({
      where: { id: first.id },
      data: { expiresAt: new Date() },
    });
    await service['startScheduledRun']();
    const second = await prisma.backupRun.findFirstOrThrow({
      where: { triggerType: 'scheduled', id: { notIn: [first.id, failed.id] } },
      orderBy: { createdAt: 'desc' },
    });
    runs.push(second.id);
    expect(
      (await waitFor(second.id, 'status', 'completed')).retentionClass,
    ).toBe('daily');
    await app.get(BackupRetentionService).enforce();
  });

  it('does not fail a completed run while retention is busy', async () => {
    let unlock: (() => void) | undefined;
    let locked: (() => void) | undefined;
    const lockedPromise = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const release = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${71_901_207n})`;
        locked?.();
        await release;
      },
      { timeout: 15_000 },
    );
    await lockedPromise;
    try {
      const response = await admin.post(API).expect(202);
      const id = (response.body as { id: string }).id;
      runs.push(id);
      await waitFor(id, 'status', 'completed');
    } finally {
      unlock?.();
      await holder;
      await app.get(BackupRetentionService).enforce();
    }
  });
});
