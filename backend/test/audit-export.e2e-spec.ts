import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const PASSWORD = 'AuditExportPass123';
const HEADERS = [
  'time (ISO UTC)',
  'user name',
  'role',
  'hospital',
  'action',
  'item type',
  'item id',
  'patient identifier',
  'interface',
  'IP',
  'device',
  'changes',
];

type Agent = ReturnType<typeof request.agent>;
type FixtureUser = { id: string; email: string };
type AuditFixture = {
  userId: string;
  hospitalId: string;
  action: string;
  itemType: string;
  itemId?: string;
  patientId?: string;
  occurredAt?: Date;
  changes?: Prisma.InputJsonValue;
  device?: string;
};

function parseCsv(csv: string): string[][] {
  const text = csv.startsWith('\uFEFF') ? csv.slice(1) : csv;
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ',') {
      record.push(field);
      field = '';
    } else if (character === '\r' && text[index + 1] === '\n') {
      record.push(field);
      records.push(record);
      record = [];
      field = '';
      index += 1;
    } else {
      field += character;
    }
  }

  if (quoted) throw new Error('CSV ended inside a quoted field');
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

function responseBody<T>(response: { body: unknown }): T {
  return response.body as T;
}

describe('Audit CSV export (BR-02/09)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let hospitalAdmin: FixtureUser;
  let doctor: FixtureUser;
  let systemAdmin: FixtureUser;
  let hospitalAId: string;
  let hospitalBId: string;
  let filterActor: FixtureUser;
  let capActor: FixtureUser;
  let injectionActor: FixtureUser;
  let csvActor: FixtureUser;
  let hiddenPatientId: string;
  let hospitalAgent: Agent;
  let doctorAgent: Agent;
  let systemAgent: Agent;
  const userIds = new Set<string>();
  const hospitalIds = new Set<string>();
  const sessionIds = new Set<string>();
  const previousExportLimit = process.env.AUDIT_EXPORT_MAX_ROWS;

  function restoreExportLimit() {
    if (previousExportLimit === undefined) {
      delete process.env.AUDIT_EXPORT_MAX_ROWS;
    } else {
      process.env.AUDIT_EXPORT_MAX_ROWS = previousExportLimit;
    }
  }

  async function createUser(label: string): Promise<FixtureUser> {
    const email = `${label}-${randomUUID()}@naillog.test`;
    const user = await prisma.user.create({
      data: {
        firstName: label,
        lastName: 'AuditExportTest',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
      select: { id: true },
    });
    userIds.add(user.id);
    await prisma.userEmailAddress.create({
      data: { userId: user.id, email },
    });
    return { id: user.id, email };
  }

  async function createHospital(name: string, createdBy: string) {
    const hospital = await prisma.hospital.create({
      data: {
        nameEn: name,
        address: 'Audit export test address',
        phoneNumber: '+6621234567',
        createdBy,
      },
      select: { id: true },
    });
    hospitalIds.add(hospital.id);
    return hospital.id;
  }

  async function addRole(
    userId: string,
    hospitalId: string,
    role: 'hospital_admin' | 'doctor',
    grantedBy: string,
  ) {
    const email = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId },
      select: { id: true },
    });
    const membership = await prisma.hospitalMembership.create({
      data: { userId, hospitalId, emailAddressId: email.id },
      select: { id: true },
    });
    await prisma.membershipRole.create({
      data: { membershipId: membership.id, role, grantedBy },
    });
  }

  async function createAgent(
    userId: string,
    authInterface: 'system_admin_web' | 'hospital_admin_web' | 'app',
    hospitalId: string | null,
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
        currentHospitalId: hospitalId,
        currentRole: authInterface === 'system_admin_web' ? null : role,
        createdAt: now,
        lastActiveAt: now,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      },
    });
    sessionIds.add(sessionId);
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

  async function createAuditRow(input: AuditFixture) {
    return prisma.auditLog.create({
      data: {
        userId: input.userId,
        roleAtTime: 'doctor',
        hospitalId: input.hospitalId,
        action: input.action,
        itemType: input.itemType,
        itemId: input.itemId ?? randomUUID(),
        ...(input.patientId ? { patientId: input.patientId } : {}),
        ...(input.occurredAt ? { occurredAt: input.occurredAt } : {}),
        ...(input.changes ? { changes: input.changes } : {}),
        ...(input.device ? { device: input.device } : {}),
        interface: 'app',
        ipAddress: '192.0.2.10',
      },
      select: { itemId: true, patientId: true },
    });
  }

  beforeAll(async () => {
    process.env.AUDIT_EXPORT_MAX_ROWS = '2';
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    restoreExportLimit();
    prisma = app.get(PrismaService);

    const fixtureKey = randomUUID();
    systemAdmin = await createUser(`audit-export-system-${fixtureKey}`);
    hospitalAdmin = await createUser(`audit-export-admin-${fixtureKey}`);
    doctor = await createUser(`audit-export-doctor-${fixtureKey}`);
    hospitalAId = await createHospital(
      `Audit Export Hospital A ${fixtureKey}`,
      systemAdmin.id,
    );
    hospitalBId = await createHospital(
      `Audit Export Hospital B ${fixtureKey}`,
      systemAdmin.id,
    );
    const systemEmail = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId: systemAdmin.id },
      select: { id: true },
    });
    await prisma.systemAdminGrant.create({
      data: {
        userId: systemAdmin.id,
        emailAddressId: systemEmail.id,
        grantedBy: systemAdmin.id,
      },
    });
    await addRole(
      hospitalAdmin.id,
      hospitalAId,
      'hospital_admin',
      systemAdmin.id,
    );
    await addRole(
      hospitalAdmin.id,
      hospitalBId,
      'hospital_admin',
      systemAdmin.id,
    );
    await addRole(doctor.id, hospitalAId, 'doctor', systemAdmin.id);

    hospitalAgent = await createAgent(
      hospitalAdmin.id,
      'hospital_admin_web',
      hospitalAId,
      'hospital_admin',
    );
    doctorAgent = await createAgent(doctor.id, 'app', hospitalAId, 'doctor');
    systemAgent = await createAgent(
      systemAdmin.id,
      'system_admin_web',
      null,
      'system_admin',
    );

    hiddenPatientId = randomUUID();
    await createAuditRow({
      userId: doctor.id,
      hospitalId: hospitalAId,
      action: 'CREATED',
      itemType: 'patient',
      patientId: hiddenPatientId,
      changes: { patientName: `Hidden Patient ${fixtureKey}` },
    });
    await createAuditRow({
      userId: doctor.id,
      hospitalId: hospitalBId,
      action: 'CREATED',
      itemType: 'patient',
      patientId: randomUUID(),
    });

    filterActor = await createUser(`audit-export-filter-${fixtureKey}`);
    await createAuditRow({
      userId: filterActor.id,
      hospitalId: hospitalAId,
      action: 'UPDATED',
      itemType: 'user',
      occurredAt: new Date('2020-01-02T03:04:05.000Z'),
    });
    await createAuditRow({
      userId: filterActor.id,
      hospitalId: hospitalAId,
      action: 'UPDATED',
      itemType: 'user',
      occurredAt: new Date('2020-01-03T03:04:05.000Z'),
    });
    await createAuditRow({
      userId: filterActor.id,
      hospitalId: hospitalAId,
      action: 'SOFT_DELETED',
      itemType: 'user',
      occurredAt: new Date('2020-01-04T03:04:05.000Z'),
    });

    capActor = await createUser(`audit-export-cap-${fixtureKey}`);
    for (let index = 0; index < 3; index += 1) {
      await createAuditRow({
        userId: capActor.id,
        hospitalId: hospitalAId,
        action: 'UPDATED',
        itemType: 'user',
      });
    }

    injectionActor = await createUser(`audit-export-injection-${fixtureKey}`);
    await createAuditRow({
      userId: injectionActor.id,
      hospitalId: hospitalAId,
      action: 'UPDATED',
      itemType: 'user',
      device: '=1+1',
    });

    csvActor = await createUser(`audit-export-csv-${fixtureKey}`);
    await createAuditRow({
      userId: csvActor.id,
      hospitalId: hospitalAId,
      action: 'UPDATED',
      itemType: 'user',
      device: 'browser,"quality check"\r\nsecond line',
    });
  });

  afterAll(async () => {
    if (prisma && sessionIds.size) {
      await prisma.userSession.deleteMany({
        where: { id: { in: [...sessionIds] } },
      });
    }
    if (prisma && userIds.size) {
      const ids = [...userIds];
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
            ...(hospitalIds.size
              ? [{ hospitalId: { in: [...hospitalIds] } }]
              : []),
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
      if (hospitalIds.size) {
        await prisma.hospital.updateMany({
          where: { id: { in: [...hospitalIds] } },
          data: { createdBy: null },
        });
      }
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (prisma && hospitalIds.size) {
      await prisma.hospital.deleteMany({
        where: { id: { in: [...hospitalIds] } },
      });
    }
    restoreExportLimit();
    await app?.close();
  });

  it('scopes hospital exports, returns 403 to doctors, and includes BOM and headers', async () => {
    const query = `userId=${doctor.id}&action=CREATED`;
    const list = await hospitalAgent
      .get(`${API}/hospital-admin/audit-logs?${query}`)
      .expect(200);
    const listEntries = responseBody<{
      items: Array<{ itemId: string | null }>;
    }>(list);
    const response = await hospitalAgent
      .get(`${API}/hospital-admin/audit-logs/export?${query}`)
      .expect(200);
    const rows = parseCsv(response.text);

    expect(response.text.charCodeAt(0)).toBe(0xfeff);
    expect(rows[0]).toEqual(HEADERS);
    expect(response.headers['content-type']).toMatch(
      /text\/csv; charset=utf-8/i,
    );
    expect(response.headers['content-disposition']).toMatch(
      new RegExp(
        `attachment; filename="audit-logs-${new Date().toISOString().slice(0, 10)}\\.csv"`,
      ),
    );
    expect(rows.slice(1).map((row) => row[4])).toEqual(['CREATED']);
    expect(rows).toHaveLength(listEntries.items.length + 1);
    expect(rows).toHaveLength(2);
    await doctorAgent
      .get(`${API}/hospital-admin/audit-logs/export`)
      .expect(403);
  });

  it('uses the same filters as the hospital list and records one export audit with the row count', async () => {
    const query = new URLSearchParams({
      userId: filterActor.id,
      action: 'UPDATED',
      from: '2020-01-01T00:00:00.000Z',
      to: '2020-01-03T23:59:59.999Z',
    }).toString();
    const list = await hospitalAgent
      .get(`${API}/hospital-admin/audit-logs?${query}`)
      .expect(200);
    const listEntries = responseBody<{
      items: Array<{ itemId: string | null }>;
    }>(list);
    const before = await prisma.auditLog.count({
      where: { userId: hospitalAdmin.id, action: 'EXPORT' },
    });
    const response = await hospitalAgent
      .get(`${API}/hospital-admin/audit-logs/export?${query}`)
      .expect(200);
    const rows = parseCsv(response.text);
    const exportedItemIds = rows.slice(1).map((row) => row[6]);

    expect(exportedItemIds).toEqual(listEntries.items.map((row) => row.itemId));
    const after = await prisma.auditLog.count({
      where: { userId: hospitalAdmin.id, action: 'EXPORT' },
    });
    expect(after - before).toBe(1);
    const exportAudit = await prisma.auditLog.findFirstOrThrow({
      where: { userId: hospitalAdmin.id, action: 'EXPORT' },
      orderBy: { id: 'desc' },
    });
    expect(exportAudit).toMatchObject({
      roleAtTime: 'hospital_admin',
      hospitalId: hospitalAId,
      itemType: 'audit_log',
      changes: {
        filters: {
          userId: filterActor.id,
          action: 'UPDATED',
          from: '2020-01-01T00:00:00.000Z',
          to: '2020-01-03T23:59:59.999Z',
          patientId: null,
          cursor: null,
        },
        rowCount: 2,
      },
    });
  });

  it('omits patient names and changes from system-admin patient rows', async () => {
    const list = await systemAgent
      .get(
        `${API}/system-admin/audit-logs?hospitalId=${hospitalAId}&userId=${doctor.id}&action=CREATED`,
      )
      .expect(200);
    const listEntries = responseBody<{
      items: Array<{ itemId: string | null; patientId: string | null }>;
    }>(list);
    const response = await systemAgent
      .get(
        `${API}/system-admin/audit-logs/export?hospitalId=${hospitalAId}&userId=${doctor.id}&action=CREATED`,
      )
      .expect(200);
    const rows = parseCsv(response.text);
    const listedPatient = listEntries.items[0];
    if (!listedPatient)
      throw new Error('Expected one listed patient audit row');
    const patientRow = rows
      .slice(1)
      .find((row) => row[6] === listedPatient.itemId);

    expect(listEntries.items).toHaveLength(1);
    expect(listedPatient.patientId).toBe(hiddenPatientId);
    expect(patientRow).toBeDefined();
    expect(patientRow?.[7]).toBe(hiddenPatientId);
    expect(patientRow?.[11]).toBe('');
    expect(response.text).not.toContain('Hidden Patient');
  });

  it('returns 413 with a narrow-filters message when the row cap is exceeded', async () => {
    const response = await hospitalAgent
      .get(
        `${API}/hospital-admin/audit-logs/export?userId=${capActor.id}&action=UPDATED`,
      )
      .expect(413);
    expect(responseBody<{ message: string }>(response).message).toMatch(
      /narrow the filters/i,
    );
  });

  it('neutralizes formula cells and round-trips quotes and embedded line breaks', async () => {
    const injectionResponse = await hospitalAgent
      .get(
        `${API}/hospital-admin/audit-logs/export?userId=${injectionActor.id}&action=UPDATED`,
      )
      .expect(200);
    expect(parseCsv(injectionResponse.text)[1][10]).toBe("'=1+1");

    const csvResponse = await hospitalAgent
      .get(
        `${API}/hospital-admin/audit-logs/export?userId=${csvActor.id}&action=UPDATED`,
      )
      .expect(200);
    expect(parseCsv(csvResponse.text)[1][10]).toBe(
      'browser,"quality check"\r\nsecond line',
    );
  });
});
