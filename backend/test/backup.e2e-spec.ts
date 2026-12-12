import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { BACKUP_RUNNER } from '../src/backup/backup-runner';
import { BackupRunnerService } from '../src/backup/backup-runner.service';
import { BackupService } from '../src/backup/backup.service';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';
import { FakeBackupRunner } from './fake-backup-runner';
import { backupFolderName } from '../src/common/backup-folder';

const API = '/api/v1/system-admin/backups';
const PASSWORD = 'BackupE2ePass123';
type Agent = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type ResponseBody<T> = { body: T };

function bodyAs<T>(response: ResponseBody<T>): T {
  return response.body;
}

describe('System backups (FR-SAB-01/02/05)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let runner: FakeBackupRunner;
  let systemAdmin: TestUser;
  let secondSystemAdmin: TestUser;
  let hospitalAdmin: TestUser;
  let doctor: TestUser;
  let systemAgent: Agent;
  let hospitalAgent: Agent;
  let doctorAgent: Agent;
  let hospitalId: string;
  const users = new Set<string>();
  const hospitals = new Set<string>();
  const sessions = new Set<string>();
  const backupRuns = new Set<string>();
  const sendNotification = jest.fn<Promise<void>, [unknown]>();

  async function createApp(): Promise<void> {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .overrideProvider(BACKUP_RUNNER)
      .useValue(runner)
      .overrideProvider(EmailService)
      .useValue({ sendNotification })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);
  }

  async function createUser(label: string): Promise<TestUser> {
    const email = `${label}-${randomUUID()}@naillog.test`;
    const user = await prisma.user.create({
      data: {
        firstName: label,
        lastName: 'BackupTest',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
      select: { id: true },
    });
    users.add(user.id);
    await prisma.userEmailAddress.create({
      data: { userId: user.id, email },
    });
    return { id: user.id, email };
  }

  async function createAgent(
    userId: string,
    authInterface: 'system_admin_web' | 'hospital_admin_web' | 'app',
    currentHospitalId: string | null,
    role: 'system_admin' | 'hospital_admin' | 'doctor',
  ): Promise<Agent> {
    const sessionId = randomUUID();
    const now = new Date();
    await prisma.userSession.create({
      data: {
        id: sessionId,
        userId,
        interface: authInterface,
        refreshTokenHash: createHash('sha256')
          .update(randomUUID())
          .digest('hex'),
        keepLoggedIn: true,
        currentHospitalId,
        currentRole: authInterface === 'system_admin_web' ? null : role,
        createdAt: now,
        lastActiveAt: now,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      },
    });
    sessions.add(sessionId);
    const token = await app
      .get(JwtService)
      .signAsync({ sub: userId, sid: sessionId });
    const agent = request.agent(app.getHttpServer());
    agent.jar.setCookie(
      `naillog_access_token=${token}; Path=/; HttpOnly`,
      '127.0.0.1',
      '/',
    );
    return agent;
  }

  async function waitForStatus(
    runId: string,
    statuses: readonly string[],
  ): Promise<string> {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      const run = await prisma.backupRun.findUnique({
        where: { id: runId },
        select: { status: true },
      });
      if (run && statuses.includes(run.status)) return run.status;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Backup ${runId} did not reach an expected status.`);
  }

  async function startBackup(): Promise<string> {
    const response = await systemAgent.post(API).expect(202);
    const result = bodyAs<{ id: string; status: string }>(response);
    expect(result.status).toBe('queued');
    backupRuns.add(result.id);
    return result.id;
  }

  beforeAll(async () => {
    runner = new FakeBackupRunner();
    await createApp();

    const fixtureKey = randomUUID();
    systemAdmin = await createUser(`backup-system-${fixtureKey}`);
    secondSystemAdmin = await createUser(`backup-system-two-${fixtureKey}`);
    hospitalAdmin = await createUser(`backup-admin-${fixtureKey}`);
    doctor = await createUser(`backup-doctor-${fixtureKey}`);
    const adminEmail = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId: systemAdmin.id },
      select: { id: true },
    });
    await prisma.systemAdminGrant.create({
      data: {
        userId: systemAdmin.id,
        emailAddressId: adminEmail.id,
        grantedBy: systemAdmin.id,
      },
    });
    const secondEmail = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId: secondSystemAdmin.id },
    });
    await prisma.systemAdminGrant.create({
      data: {
        userId: secondSystemAdmin.id,
        emailAddressId: secondEmail.id,
        grantedBy: systemAdmin.id,
      },
    });
    const hospital = await prisma.hospital.create({
      data: {
        nameEn: `Backup Test Hospital ${fixtureKey}`,
        address: 'Backup test address',
        phoneNumber: '+6621234567',
        createdBy: systemAdmin.id,
      },
      select: { id: true },
    });
    hospitalId = hospital.id;
    hospitals.add(hospitalId);

    for (const [user, role] of [
      [hospitalAdmin, 'hospital_admin'],
      [doctor, 'doctor'],
    ] as const) {
      const email = await prisma.userEmailAddress.findFirstOrThrow({
        where: { userId: user.id },
        select: { id: true },
      });
      const membership = await prisma.hospitalMembership.create({
        data: {
          userId: user.id,
          hospitalId,
          emailAddressId: email.id,
        },
        select: { id: true },
      });
      await prisma.membershipRole.create({
        data: {
          membershipId: membership.id,
          role,
          grantedBy: systemAdmin.id,
        },
      });
    }

    systemAgent = await createAgent(
      systemAdmin.id,
      'system_admin_web',
      null,
      'system_admin',
    );
    hospitalAgent = await createAgent(
      hospitalAdmin.id,
      'hospital_admin_web',
      hospitalId,
      'hospital_admin',
    );
    doctorAgent = await createAgent(doctor.id, 'app', hospitalId, 'doctor');
  });

  afterAll(async () => {
    runner.releaseRun();
    if (prisma && backupRuns.size) {
      await prisma.backupNotification.deleteMany({
        where: { backupRunId: { in: [...backupRuns] } },
      });
      await prisma.backupArtifact.deleteMany({
        where: { backupRunId: { in: [...backupRuns] } },
      });
      await prisma.backupRun.deleteMany({
        where: { id: { in: [...backupRuns] } },
      });
    }
    if (prisma && sessions.size) {
      await prisma.userSession.deleteMany({
        where: { id: { in: [...sessions] } },
      });
    }
    if (prisma && users.size) {
      const ids = [...users];
      await prisma.membershipRole.deleteMany({
        where: {
          OR: [
            { membership: { userId: { in: ids } } },
            { grantedBy: { in: ids } },
          ],
        },
      });
      await prisma.hospitalMembership.deleteMany({
        where: {
          OR: [
            { userId: { in: ids } },
            ...(hospitals.size ? [{ hospitalId: { in: [...hospitals] } }] : []),
          ],
        },
      });
      await prisma.systemAdminGrant.deleteMany({
        where: {
          OR: [{ userId: { in: ids } }, { grantedBy: { in: ids } }],
        },
      });
      await prisma.userEmailAddress.deleteMany({
        where: { userId: { in: ids } },
      });
      if (hospitals.size) {
        await prisma.hospital.updateMany({
          where: { id: { in: [...hospitals] } },
          data: { createdBy: null, deletedBy: null },
        });
      }
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (prisma && hospitals.size) {
      await prisma.hospital.deleteMany({
        where: { id: { in: [...hospitals] } },
      });
    }
    await app?.close();
  });

  it('denies doctors and hospital admins on all backup endpoints', async () => {
    for (const agent of [doctorAgent, hospitalAgent]) {
      await agent.get(API).expect(403);
      await agent.post(API).expect(403);
      await agent.get(`${API}/${randomUUID()}`).expect(403);
    }
  });

  it('writes history, both artifacts, and the BACKUP_STARTED audit entry', async () => {
    const runId = await startBackup();
    expect(await waitForStatus(runId, ['completed', 'failed'])).toBe(
      'completed',
    );

    const historyResponse = await systemAgent.get(API).expect(200);
    const history = bodyAs<{
      items: Array<{
        id: string;
        backupType: string;
        triggerType: string;
        status: string;
        startedBy: string;
        durationMs: number;
      }>;
    }>(historyResponse);
    expect(history.items[0]).toMatchObject({
      id: runId,
      backupType: 'full',
      triggerType: 'on_demand',
      status: 'completed',
    });
    expect(history.items[0]?.startedBy).toContain('backup-system-');
    expect(history.items[0]?.durationMs).toEqual(expect.any(Number));

    const detailResponse = await systemAgent.get(`${API}/${runId}`).expect(200);
    const detail = bodyAs<{
      artifacts: Array<{
        component: string;
        status: string;
        storageLocation: string | null;
      }>;
    }>(detailResponse);
    // Folder = run start time in Bangkok + short run ID, e.g. 2026-12-12_21-28-36_b56f4669.
    const run = await prisma.backupRun.findUniqueOrThrow({
      where: { id: runId },
    });
    const folder = backupFolderName(runId, run.startedAt!);
    expect(folder).toMatch(
      new RegExp(
        `^\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}_${runId.slice(0, 8)}$`,
      ),
    );
    expect(detail.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          component: 'database',
          status: 'completed',
          storageLocation: `${folder}/naillog-db_${folder}.dump`,
        }),
        expect.objectContaining({
          component: 'photo_storage',
          status: 'completed',
          storageLocation: `${folder}/objects`,
        }),
      ]),
    );
    const auditEntry = await prisma.auditLog.findFirst({
      where: {
        userId: systemAdmin.id,
        action: 'BACKUP_STARTED',
        itemId: runId,
      },
    });
    expect(auditEntry).toMatchObject({
      roleAtTime: 'system_admin',
      hospitalId: null,
      itemType: 'backup',
      changes: { backupType: 'full', triggerType: 'on_demand' },
    });

    const serialized = JSON.stringify({ history, detail });
    expect(serialized).not.toContain('/backups');
    expect(serialized).not.toMatch(/postgres(?:ql)?:\/\//i);
    expect(
      detail.artifacts.every(
        ({ storageLocation }) => !storageLocation?.startsWith('/'),
      ),
    ).toBe(true);
  });

  it('returns 409 while a queued or running backup is active', async () => {
    runner.pauseNextRun();
    const runId = await startBackup();
    await runner.waitUntilStarted();
    const second = await systemAgent.post(API).expect(409);
    expect(bodyAs<{ code: string }>(second).code).toBe('BACKUP_IN_PROGRESS');
    runner.releaseRun();
    expect(await waitForStatus(runId, ['completed', 'failed'])).toBe(
      'completed',
    );
  });

  it('records a failed runner without artifacts that appear complete or leaked secrets', async () => {
    sendNotification.mockClear();
    runner.failNextRun(
      new Error(
        'postgresql://backup_user:secret-value@db/private password=secret-value /srv/private/backups',
      ),
    );
    const runId = await startBackup();
    expect(await waitForStatus(runId, ['completed', 'failed'])).toBe('failed');
    const response = await systemAgent.get(`${API}/${runId}`).expect(200);
    const detail = bodyAs<{
      status: string;
      errorSummary: string | null;
      artifacts: Array<{ status: string; storageLocation: string | null }>;
    }>(response);
    expect(detail.status).toBe('failed');
    expect(detail.errorSummary).toBe('Backup execution failed.');
    expect(detail.artifacts).toHaveLength(2);
    expect(detail.artifacts.every(({ status }) => status === 'failed')).toBe(
      true,
    );
    expect(
      detail.artifacts.every(({ storageLocation }) => storageLocation === null),
    ).toBe(true);
    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain('secret-value');
    expect(serialized).not.toContain('postgresql://');
    expect(serialized).not.toContain('/srv/private/backups');
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it('notifies active system administrators of scheduled failures even when one email fails (FR-SAB-03)', async () => {
    const recipients = await prisma.systemAdminGrant.findMany({
      where: {
        revokedAt: null,
        user: { status: 'active' },
        email: { isUserActive: true },
      },
      select: { userId: true },
      distinct: ['userId'],
    });
    sendNotification.mockReset();
    sendNotification.mockImplementation((input) => {
      const { email } = input as { email: string };
      if (email === secondSystemAdmin.email)
        return Promise.reject(new Error('SMTP failed'));
      return Promise.resolve();
    });
    runner.failNextRun(new Error('scheduled failure'));
    await app.get(BackupService)['startScheduledRun']();
    const run = await prisma.backupRun.findFirstOrThrow({
      where: { triggerType: 'scheduled' },
      orderBy: { createdAt: 'desc' },
    });
    backupRuns.add(run.id);
    expect(await waitForStatus(run.id, ['failed'])).toBe('failed');
    let rows = await prisma.backupNotification.findMany({
      where: { backupRunId: run.id },
    });
    for (
      let attempt = 0;
      rows.length < recipients.length && attempt < 120;
      attempt += 1
    ) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      rows = await prisma.backupNotification.findMany({
        where: { backupRunId: run.id },
      });
    }
    expect(rows).toHaveLength(recipients.length);
    expect(sendNotification).toHaveBeenCalledTimes(recipients.length);
    expect(
      rows.find((row) => row.recipientUserId === systemAdmin.id),
    ).toMatchObject({
      status: 'sent',
      recipientEmail: systemAdmin.email,
    });
    expect(
      rows.find((row) => row.recipientUserId === secondSystemAdmin.id),
    ).toMatchObject({
      status: 'failed',
      errorSummary: 'Email delivery failed.',
    });
    expect(
      (await prisma.backupRun.findUniqueOrThrow({ where: { id: run.id } }))
        .status,
    ).toBe('failed');
    sendNotification.mockReset();
  });

  it('recovers crashed running rows when the application starts', async () => {
    const run = await prisma.backupRun.create({
      data: {
        backupType: 'full',
        triggerType: 'on_demand',
        retentionClass: 'daily',
        status: 'running',
        startedBy: systemAdmin.id,
        startedAt: new Date(Date.now() - 60_000),
      },
      select: { id: true },
    });
    backupRuns.add(run.id);
    await prisma.backupArtifact.createMany({
      data: ['database', 'photo_storage'].map((component) => ({
        backupRunId: run.id,
        component,
        status: 'running',
      })),
    });

    await app.close();
    await createApp();
    systemAgent = await createAgent(
      systemAdmin.id,
      'system_admin_web',
      null,
      'system_admin',
    );

    const response = await systemAgent.get(`${API}/${run.id}`).expect(200);
    const recovered = bodyAs<{
      status: string;
      errorSummary: string | null;
      artifacts: Array<{ status: string }>;
    }>(response);
    expect(recovered.status).toBe('failed');
    expect(recovered.errorSummary).toMatch(/application restarted/i);
    expect(recovered.artifacts.every(({ status }) => status === 'failed')).toBe(
      true,
    );
  });

  const realBackupTest = process.env.BACKUP_E2E === 'true' ? it : it.skip;
  realBackupTest(
    'runs the real pg_dump runner into a temporary directory',
    async () => {
      const directory = await mkdtemp(join(tmpdir(), 'naillog-backup-e2e-'));
      try {
        const config = new ConfigService({
          DATABASE_URL: process.env.TEST_DATABASE_URL,
          BACKUP_DIR: directory,
          MINIO_ENDPOINT: process.env.MINIO_ENDPOINT ?? 'http://127.0.0.1:9000',
          MINIO_ACCESS_KEY:
            process.env.MINIO_ACCESS_KEY ?? 'test-minio-access-key',
          MINIO_SECRET_KEY:
            process.env.MINIO_SECRET_KEY ?? 'test-minio-secret-key',
          MINIO_BUCKET: process.env.MINIO_BUCKET ?? 'naillog-test',
          MINIO_REGION: process.env.MINIO_REGION ?? 'us-east-1',
        });
        const realRunner = new BackupRunnerService(config, prisma);
        const runId = randomUUID();
        const result = await realRunner.run(
          runId,
          new Date('2026-12-12T14:28:36Z'),
        );
        const databaseArtifact = result.artifacts.find(
          ({ component }) => component === 'database',
        );
        expect(databaseArtifact?.status).toBe('completed');
        expect(databaseArtifact?.storageLocation).toBe(
          `2026-12-12_21-28-36_${runId.slice(0, 8)}/naillog-db_2026-12-12_21-28-36_${runId.slice(0, 8)}.dump`,
        );
        const dumpPath = join(directory, databaseArtifact!.storageLocation!);
        expect((await stat(dumpPath)).size).toBeGreaterThan(0);
        expect(databaseArtifact?.checksum).toMatch(/^[a-f0-9]{64}$/);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  );
});
