import {
  INestApplication,
  VersioningType,
  BadRequestException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { AppModule } from '../src/app.module';
import { AuditAction, AuditItemType } from '../src/audit/audit.constants';
import { AuditService } from '../src/audit/audit.service';
import type { AuditEntry } from '../src/audit/audit.types';
import { StorageService } from '../src/media/storage.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1/auth';

describe('Audit logging (BR-09; real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let audit: AuditService;
  let doctorId: string;
  let hospitalId: string;
  let successfulSessionId: string | null = null;
  let baselineSessionIds = new Set<string>();
  let baselineLoginAttemptIds = new Set<bigint>();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: '1',
    });
    await app.init();
    prisma = app.get(PrismaService);
    audit = app.get(AuditService);

    const doctorEmail = await prisma.userEmailAddress.findFirst({
      where: { email: 'doctor-a@naillog.test' },
      select: { userId: true },
    });
    const hospital = await prisma.hospital.findFirst({
      where: { nameEn: 'Naillog Hospital A' },
      select: { id: true },
    });
    if (!doctorEmail || !hospital) {
      throw new Error(
        'Seed the dedicated TEST_DATABASE_URL before running e2e tests',
      );
    }
    doctorId = doctorEmail.userId;
    hospitalId = hospital.id;
    const sessions = await prisma.userSession.findMany({
      where: { userId: doctorId },
      select: { id: true },
    });
    baselineSessionIds = new Set(sessions.map(({ id }) => id));
    const attempts = await prisma.loginAttempt.findMany({
      select: { id: true },
    });
    baselineLoginAttemptIds = new Set(attempts.map(({ id }) => id));
  });

  afterAll(async () => {
    if (successfulSessionId && !baselineSessionIds.has(successfulSessionId)) {
      await prisma.userSession.deleteMany({
        where: { id: successfulSessionId },
      });
    }
    if (prisma && doctorId) {
      await prisma.userSession.deleteMany({
        where: {
          userId: doctorId,
          ...(baselineSessionIds.size
            ? { id: { notIn: [...baselineSessionIds] } }
            : successfulSessionId
              ? { id: { not: successfulSessionId } }
              : {}),
        },
      });
    }
    if (prisma) {
      await prisma.loginAttempt.deleteMany({
        where: baselineLoginAttemptIds.size
          ? { id: { notIn: [...baselineLoginAttemptIds] } }
          : {},
      });
    }
    await app?.close();
  });

  function validEntry(overrides: Partial<AuditEntry> = {}): AuditEntry {
    return {
      userId: doctorId,
      roleAtTime: 'doctor',
      hospitalId,
      sessionId: null,
      action: AuditAction.UPDATED,
      itemType: AuditItemType.USER,
      interface: 'app',
      ...overrides,
    };
  }

  it('rolls back audit rows with the surrounding transaction', async () => {
    const itemId = randomUUID();
    await expect(
      prisma.$transaction(async (tx) => {
        await audit.record(validEntry({ itemId }), tx);
        throw new Error('force rollback');
      }),
    ).rejects.toThrow('force rollback');

    await expect(
      prisma.auditLog.findFirst({
        where: { itemId, action: AuditAction.UPDATED },
      }),
    ).resolves.toBeNull();
  });

  it('rolls back a business update when record rejects an invalid entry', async () => {
    const previous = await prisma.user.findUniqueOrThrow({
      where: { id: doctorId },
      select: { lastLoginAt: true },
    });
    const changedAt = new Date('2001-01-01T00:00:00.000Z');

    await expect(
      prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: doctorId },
          data: { lastLoginAt: changedAt },
        });
        await audit.record(validEntry({ userId: null }), tx);
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      prisma.user.findUniqueOrThrow({
        where: { id: doctorId },
        select: { lastLoginAt: true },
      }),
    ).resolves.toEqual(previous);
  });

  it('rejects missing actor user, role, or hospital except for allowed cases', async () => {
    await expect(audit.record(validEntry({ userId: null }))).rejects.toThrow(
      'Audit actor user is required',
    );
    await expect(
      audit.record(validEntry({ roleAtTime: null })),
    ).rejects.toThrow('Audit actor role is required');
    await expect(
      audit.record(validEntry({ hospitalId: null })),
    ).rejects.toThrow('Audit hospital is required');

    await expect(
      audit.record(
        validEntry({
          userId: null,
          roleAtTime: null,
          hospitalId: null,
          action: AuditAction.LOGIN_FAILED,
        }),
      ),
    ).resolves.toBeUndefined();
    await expect(
      audit.record(
        validEntry({
          hospitalId: null,
          interface: 'system_admin_web',
        }),
      ),
    ).resolves.toBeUndefined();
  });

  it('audits a successful login with its resolved hospital, role, and interface', async () => {
    const device = `audit-success-${randomUUID()}`;
    const response = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .set('User-Agent', device)
      .send({
        identifier: 'doctor-a@naillog.test',
        password: 'Password123',
      })
      .expect(200);
    const loginBody = response.body as { requiresHospitalChoice: boolean };
    expect(loginBody.requiresHospitalChoice).toBe(false);
    expect(response.headers['set-cookie']).toBeDefined();

    const rows = await prisma.auditLog.findMany({
      where: {
        action: AuditAction.LOGIN,
        userId: doctorId,
        device,
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      roleAtTime: 'doctor',
      hospitalId,
      interface: 'app',
      device,
    });
    expect(rows[0].sessionId).toEqual(expect.any(String));
    successfulSessionId = rows[0].sessionId;
  });

  it('audits unknown failed login with only the identifier hash, never the identifier', async () => {
    const identifier = `audit-missing-${randomUUID()}@naillog.test`;
    const device = `audit-failed-${randomUUID()}`;
    const identifierHash = hashIdentityDocument(
      identifier,
      process.env.NATIONAL_ID_HASH_KEY!,
    );

    await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .set('User-Agent', device)
      .send({ identifier, password: 'Password123' })
      .expect(401);

    const rows = await prisma.auditLog.findMany({
      where: {
        action: AuditAction.LOGIN_FAILED,
        interface: 'app',
        device,
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: null,
      roleAtTime: null,
      hospitalId: null,
      interface: 'app',
      device,
      changes: { identifierHash },
    });
    expect(
      JSON.stringify(rows[0], (_, value: unknown) =>
        typeof value === 'bigint' ? value.toString() : value,
      ),
    ).not.toContain(identifier);
  });

  it('resolves the actor for a failed login when the identifier matches an account', async () => {
    const identifier = 'doctor-a@naillog.test';
    const device = `audit-known-failed-${randomUUID()}`;
    const identifierHash = hashIdentityDocument(
      identifier,
      process.env.NATIONAL_ID_HASH_KEY!,
    );

    await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .set('User-Agent', device)
      .send({ identifier, password: 'WrongPassword123' })
      .expect(401);

    const rows = await prisma.auditLog.findMany({
      where: {
        action: AuditAction.LOGIN_FAILED,
        interface: 'app',
        device,
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: doctorId,
      roleAtTime: null,
      hospitalId: null,
      interface: 'app',
      device,
      changes: { identifierHash },
    });
    expect(
      JSON.stringify(rows[0], (_, value: unknown) =>
        typeof value === 'bigint' ? value.toString() : value,
      ),
    ).not.toContain(identifier);
  });

  it('rejects UPDATE and DELETE at the database level (BR-09)', async () => {
    const itemId = randomUUID();
    await audit.record(validEntry({ itemId }));
    const row = await prisma.auditLog.findFirstOrThrow({
      where: { itemId, action: AuditAction.UPDATED },
      select: { id: true },
    });

    await expect(
      prisma.$executeRaw`UPDATE audit_logs SET action = 'CREATED' WHERE id = ${row.id}`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`DELETE FROM audit_logs WHERE id = ${row.id}`,
    ).rejects.toThrow();
    await expect(
      prisma.auditLog.findUnique({ where: { id: row.id } }),
    ).resolves.not.toBeNull();
  });
});
