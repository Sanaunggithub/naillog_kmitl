import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuditAction, AuditItemType } from '../src/audit/audit.constants';
import { AuditService } from '../src/audit/audit.service';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1/system-admin';
const PASSWORD = 'SystemAdminPass123';
const IDENTITY_KEY = process.env.NATIONAL_ID_HASH_KEY!;

type TestAgent = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type ApiResponse = { body: unknown };
type UserOptions = {
  identityDocumentNumber?: string;
  medicalLicenseNumber?: string;
};

function bodyAs<T>(response: ApiResponse): T {
  return response.body as T;
}

describe('System admin management API (BR-03/05/09)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminAgent: TestAgent;
  let hospitalAdminAgent: TestAgent;
  let doctorAgent: TestAgent;
  let systemAdmin: TestUser;
  let hospitalAdmin: TestUser;
  let doctor: TestUser;
  let hospitalId: string;
  let hospitalBId: string;
  let externalSystemAdminCount = 0;
  const userIds = new Set<string>();
  const hospitalIds = new Set<string>();
  const sessionIds = new Set<string>();

  async function createUser(
    label: string,
    options: UserOptions = {},
  ): Promise<TestUser> {
    const email = `${label}-${randomUUID()}@naillog.test`;
    const user = await prisma.user.create({
      data: {
        firstName: label,
        lastName: 'Test',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        identityDocumentType: options.identityDocumentNumber
          ? 'passport'
          : null,
        identityDocumentNumberHash: options.identityDocumentNumber
          ? hashIdentityDocument(options.identityDocumentNumber, IDENTITY_KEY)
          : null,
        medicalLicenseNumber: options.medicalLicenseNumber ?? null,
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
        address: 'Test address',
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
    targetHospitalId: string,
    role: 'hospital_admin' | 'doctor',
    grantedBy: string,
  ) {
    const address = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId, isUserActive: true },
      select: { id: true },
    });
    const membership = await prisma.hospitalMembership.create({
      data: {
        userId,
        hospitalId: targetHospitalId,
        emailAddressId: address.id,
      },
      select: { id: true },
    });
    await prisma.membershipRole.create({
      data: { membershipId: membership.id, role, grantedBy },
    });
    return membership.id;
  }

  async function createAgent(
    userId: string,
    authInterface: 'system_admin_web' | 'hospital_admin_web' | 'app',
    targetHospitalId: string | null,
    role: 'system_admin' | 'hospital_admin' | 'doctor',
  ): Promise<TestAgent> {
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
        currentHospitalId: targetHospitalId,
        currentRole: authInterface === 'system_admin_web' ? null : role,
        createdAt: now,
        lastActiveAt: now,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      },
    });
    sessionIds.add(sessionId);
    const jwt = app.get(JwtService);
    const token = await jwt.signAsync({ sub: userId, sid: sessionId });
    const agent = request.agent(app.getHttpServer());
    agent.jar.setCookie(
      `naillog_access_token=${token}; Path=/; HttpOnly`,
      '127.0.0.1',
      '/',
    );
    return agent;
  }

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
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);

    systemAdmin = await createUser('sys-admin');
    await prisma.systemAdminGrant.create({
      data: {
        userId: systemAdmin.id,
        emailAddressId: (
          await prisma.userEmailAddress.findFirstOrThrow({
            where: { userId: systemAdmin.id },
            select: { id: true },
          })
        ).id,
        grantedBy: systemAdmin.id,
      },
    });
    const activeAdmins = await prisma.systemAdminGrant.count({
      where: {
        revokedAt: null,
        email: { isUserActive: true },
        user: { status: 'active' },
        userId: { not: systemAdmin.id },
      },
    });
    externalSystemAdminCount = activeAdmins;

    hospitalAdmin = await createUser('hospital-admin');
    doctor = await createUser('doctor');
    hospitalId = await createHospital(
      `System Admin Test Hospital ${randomUUID()}`,
      systemAdmin.id,
    );
    hospitalBId = await createHospital(
      `System Admin Other Hospital ${randomUUID()}`,
      systemAdmin.id,
    );
    await addRole(
      hospitalAdmin.id,
      hospitalId,
      'hospital_admin',
      systemAdmin.id,
    );
    await addRole(doctor.id, hospitalId, 'doctor', systemAdmin.id);
    adminAgent = await createAgent(
      systemAdmin.id,
      'system_admin_web',
      null,
      'system_admin',
    );
    hospitalAdminAgent = await createAgent(
      hospitalAdmin.id,
      'hospital_admin_web',
      hospitalId,
      'hospital_admin',
    );
    doctorAgent = await createAgent(doctor.id, 'app', hospitalId, 'doctor');
  });

  afterAll(async () => {
    if (prisma && sessionIds.size) {
      await prisma.userSession.deleteMany({
        where: { id: { in: [...sessionIds] } },
      });
    }
    if (prisma && userIds.size) {
      const ids = [...userIds];
      await prisma.userNotification.deleteMany({
        where: { userId: { in: ids } },
      });
      await prisma.loginAttempt.deleteMany({
        where: { userId: { in: ids } },
      });
      await prisma.membershipRole.deleteMany({
        where: {
          OR: [
            { membership: { userId: { in: ids } } },
            { grantedBy: { in: ids } },
            { revokedBy: { in: ids } },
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
          OR: [
            { userId: { in: ids } },
            { grantedBy: { in: ids } },
            { revokedBy: { in: ids } },
          ],
        },
      });
      await prisma.userEmailAddress.deleteMany({
        where: { userId: { in: ids } },
      });
      await prisma.user.updateMany({
        where: { id: { in: ids } },
        data: { disabledBy: null },
      });
      if (hospitalIds.size) {
        await prisma.hospital.updateMany({
          where: { id: { in: [...hospitalIds] } },
          data: { createdBy: null, deletedBy: null },
        });
      }
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (prisma && hospitalIds.size) {
      await prisma.hospital.deleteMany({
        where: { id: { in: [...hospitalIds] } },
      });
    }
    await app?.close();
  });

  it('returns 403 to hospital admins and doctors on every endpoint', async () => {
    const endpoints: Array<{
      method: 'get' | 'post' | 'patch' | 'delete';
      path: string;
      body?: object;
    }> = [
      {
        method: 'post',
        path: `${API}/hospitals`,
        body: { nameEn: 'x', address: 'x', phone: '+6621234567' },
      },
      { method: 'get', path: `${API}/hospitals` },
      { method: 'get', path: `${API}/hospitals/${hospitalId}` },
      {
        method: 'patch',
        path: `${API}/hospitals/${hospitalId}`,
        body: { nameEn: 'x' },
      },
      { method: 'delete', path: `${API}/hospitals/${hospitalId}`, body: {} },
      { method: 'post', path: `${API}/hospitals/${hospitalId}/restore` },
      { method: 'get', path: `${API}/users` },
      { method: 'get', path: `${API}/users/${doctor.id}` },
      {
        method: 'post',
        path: `${API}/users/${doctor.id}/system-admin`,
        body: { email: doctor.email },
      },
      { method: 'delete', path: `${API}/users/${doctor.id}/system-admin` },
      {
        method: 'post',
        path: `${API}/users/${doctor.id}/hospitals/${hospitalId}/hospital-admin`,
        body: {},
      },
      {
        method: 'delete',
        path: `${API}/users/${doctor.id}/hospitals/${hospitalId}/hospital-admin`,
      },
      { method: 'post', path: `${API}/users/${doctor.id}/disable` },
      { method: 'post', path: `${API}/users/${doctor.id}/enable` },
      { method: 'get', path: `${API}/audit-logs` },
    ];
    for (const agent of [hospitalAdminAgent, doctorAgent]) {
      for (const endpoint of endpoints) {
        let call = agent.get(endpoint.path);
        if (endpoint.method === 'post') call = agent.post(endpoint.path);
        if (endpoint.method === 'patch') call = agent.patch(endpoint.path);
        if (endpoint.method === 'delete') call = agent.delete(endpoint.path);
        if (endpoint.body) call = call.send(endpoint.body);
        await call.expect(403);
      }
    }
  });

  it('creates, lists, updates, soft-deletes, and restores hospitals with unique active names', async () => {
    const nameEn = `Hospital CRUD ${randomUUID()}`;
    const created = await adminAgent
      .post(`${API}/hospitals`)
      .send({ nameEn, address: 'Initial address', phone: '+6621234567' })
      .expect(201);
    const createdBody = bodyAs<{ id: string; createdBy: string }>(created);
    const createdId = createdBody.id;
    hospitalIds.add(createdId);
    expect(createdBody.createdBy).toBe(systemAdmin.id);

    await adminAgent
      .post(`${API}/hospitals`)
      .send({
        nameEn: nameEn.toUpperCase(),
        address: 'Other',
        phone: '+6621234567',
      })
      .expect(409);

    const listed = await adminAgent
      .get(`${API}/hospitals`)
      .query({ search: nameEn })
      .expect(200);
    const listBody = bodyAs<{
      items: Array<{
        counts: {
          hospitalAdmins: number;
          doctors: number;
          staff: number;
          patients: number;
          hasPublishedConsent: boolean;
        };
      }>;
    }>(listed);
    expect(listBody.items[0]?.counts).toMatchObject({
      hospitalAdmins: 0,
      doctors: 0,
      staff: 0,
      patients: 0,
      hasPublishedConsent: false,
    });
    const fetched = await adminAgent
      .get(`${API}/hospitals/${createdId}`)
      .expect(200);
    expect(bodyAs<{ nameEn: string }>(fetched).nameEn).toBe(nameEn);

    const updated = await adminAgent
      .patch(`${API}/hospitals/${createdId}`)
      .send({ address: 'Updated address', phone: '+6627654321' })
      .expect(200);
    expect(bodyAs<{ address: string }>(updated).address).toBe(
      'Updated address',
    );

    const deleted = await adminAgent
      .delete(`${API}/hospitals/${createdId}`)
      .send({ reason: 'test soft delete' })
      .expect(200);
    expect(
      bodyAs<{ status: string; counts: { users: number; patients: number } }>(
        deleted,
      ),
    ).toMatchObject({
      status: 'deleted',
      counts: { users: 0, patients: 0 },
    });
    expect(
      await prisma.hospital.findUniqueOrThrow({ where: { id: createdId } }),
    ).toMatchObject({ status: 'deleted', deletedBy: systemAdmin.id });

    const replacement = await adminAgent
      .post(`${API}/hospitals`)
      .send({ nameEn, address: 'Replacement', phone: '+6621234567' })
      .expect(201);
    const replacementId = bodyAs<{ id: string }>(replacement).id;
    hospitalIds.add(replacementId);
    await adminAgent.post(`${API}/hospitals/${createdId}/restore`).expect(409);
    await adminAgent
      .patch(`${API}/hospitals/${replacementId}`)
      .send({ nameEn: `${nameEn} replacement` })
      .expect(200);
    await adminAgent.post(`${API}/hospitals/${createdId}/restore`).expect(201);

    const actions = await prisma.auditLog.findMany({
      where: { itemId: createdId, itemType: AuditItemType.HOSPITAL },
      select: { action: true },
    });
    expect(actions.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        AuditAction.CREATED,
        AuditAction.UPDATED,
        AuditAction.SOFT_DELETED,
        AuditAction.RESTORED,
      ]),
    );
  });

  it('protects the last system admin and last hospital admin', async () => {
    const additionalSystemAdmin = await createUser('extra-system-admin');
    await adminAgent
      .post(`${API}/users/${additionalSystemAdmin.id}/system-admin`)
      .send({ email: additionalSystemAdmin.email })
      .expect(201);
    const additionalAdminAgent = await createAgent(
      additionalSystemAdmin.id,
      'system_admin_web',
      null,
      'system_admin',
    );

    if (externalSystemAdminCount === 0) {
      await additionalAdminAgent
        .delete(`${API}/users/${additionalSystemAdmin.id}/system-admin`)
        .expect(200);
      const systemAdminRemoval = adminAgent.delete(
        `${API}/users/${systemAdmin.id}/system-admin`,
      );
      const result = await systemAdminRemoval.expect(409);
      expect(bodyAs<{ code: string }>(result).code).toBe('LAST_SYSTEM_ADMIN');
    } else {
      await additionalAdminAgent
        .delete(`${API}/users/${systemAdmin.id}/system-admin`)
        .expect(200);
      await additionalAdminAgent
        .post(`${API}/users/${systemAdmin.id}/system-admin`)
        .send({ email: systemAdmin.email })
        .expect(201);
      await additionalAdminAgent
        .delete(`${API}/users/${additionalSystemAdmin.id}/system-admin`)
        .expect(200);
    }

    const secondAdmin = await createUser('second-hospital-admin');
    await addRole(secondAdmin.id, hospitalId, 'hospital_admin', systemAdmin.id);
    await adminAgent
      .delete(
        `${API}/users/${hospitalAdmin.id}/hospitals/${hospitalId}/hospital-admin`,
      )
      .expect(200);
    const lastAdminResult = await adminAgent
      .delete(
        `${API}/users/${secondAdmin.id}/hospitals/${hospitalId}/hospital-admin`,
      )
      .expect(409);
    expect(bodyAs<{ code: string }>(lastAdminResult).code).toBe(
      'LAST_HOSPITAL_ADMIN',
    );
    expect(
      await prisma.hospitalMembership.findUniqueOrThrow({
        where: {
          userId_hospitalId: { userId: secondAdmin.id, hospitalId },
        },
      }),
    ).toMatchObject({ status: 'active' });
  });

  it('assigns a hospital-admin role only with an email for new members and audits role changes', async () => {
    const target = await createUser('new-member');
    await adminAgent
      .post(`${API}/users/${target.id}/hospitals/${hospitalBId}/hospital-admin`)
      .send({})
      .expect(400);
    await adminAgent
      .post(`${API}/users/${target.id}/hospitals/${hospitalBId}/hospital-admin`)
      .send({ email: target.email })
      .expect(201);
    const membership = await prisma.hospitalMembership.findUniqueOrThrow({
      where: {
        userId_hospitalId: { userId: target.id, hospitalId: hospitalBId },
      },
      include: { roles: { where: { revokedAt: null } } },
    });
    expect(membership.roles.map(({ role }) => role)).toEqual([
      'hospital_admin',
    ]);
    const additionalHospitalAdmin = await createUser(
      'another-hospital-admin-b',
    );
    await addRole(
      additionalHospitalAdmin.id,
      hospitalBId,
      'hospital_admin',
      systemAdmin.id,
    );
    await adminAgent
      .delete(
        `${API}/users/${target.id}/hospitals/${hospitalBId}/hospital-admin`,
      )
      .expect(200);
    expect(
      await prisma.auditLog.count({
        where: {
          userId: systemAdmin.id,
          itemId: target.id,
          hospitalId: hospitalBId,
          action: { in: [AuditAction.ROLE_ADDED, AuditAction.ROLE_REMOVED] },
        },
      }),
    ).toBe(2);
  });

  it('disables users, revokes sessions, blocks login, and rejects conflicting identifiers on enable', async () => {
    const target = await createUser('disable-target', {
      identityDocumentNumber: 'ZX987654',
      medicalLicenseNumber: 'MED12345',
    });
    await addRole(target.id, hospitalBId, 'doctor', systemAdmin.id);
    const targetAgent = await createAgent(
      target.id,
      'app',
      hospitalBId,
      'doctor',
    );
    const sessionId = [...sessionIds].at(-1)!;

    await adminAgent.post(`${API}/users/${target.id}/disable`).expect(201);
    expect(
      await prisma.userSession.findUniqueOrThrow({ where: { id: sessionId } }),
    ).toMatchObject({ revokedReason: 'user_disabled' });
    await targetAgent.get(`${API}/hospitals`).expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/app/login')
      .send({ identifier: target.email, password: PASSWORD })
      .expect(401);
    expect(
      await prisma.userEmailAddress.findFirstOrThrow({
        where: { userId: target.id },
      }),
    ).toMatchObject({ isUserActive: false });

    const claimant = await createUser('identifier-claimant', {
      identityDocumentNumber: 'ZX987654',
      medicalLicenseNumber: 'MED12345',
    });
    await prisma.userEmailAddress.create({
      data: { userId: claimant.id, email: target.email },
    });
    const enableConflict = await adminAgent
      .post(`${API}/users/${target.id}/enable`)
      .expect(409);
    expect(bodyAs<{ code: string }>(enableConflict).code).toBe(
      'IDENTIFIER_IN_USE',
    );
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: target.id } }),
    ).toMatchObject({ status: 'disabled' });
    expect(
      await prisma.auditLog.count({
        where: {
          itemId: target.id,
          action: AuditAction.UPDATED,
          userId: systemAdmin.id,
        },
      }),
    ).toBe(1);
  });

  it('searches users by identity hash and license without exposing either value', async () => {
    const target = await createUser('searchable-user', {
      identityDocumentNumber: 'PP246810',
      medicalLicenseNumber: 'LIC246810',
    });
    const byIdentity = await adminAgent
      .get(`${API}/users`)
      .query({ search: 'PP246810' })
      .expect(200);
    const byLicense = await adminAgent
      .get(`${API}/users`)
      .query({ search: 'LIC246810' })
      .expect(200);
    const identityUsers = bodyAs<{ items: Array<{ id: string }> }>(
      byIdentity,
    ).items;
    const licenseUsers = bodyAs<{ items: Array<{ id: string }> }>(
      byLicense,
    ).items;
    expect(identityUsers.map((user) => user.id)).toContain(target.id);
    expect(licenseUsers.map((user) => user.id)).toContain(target.id);
    const responseText =
      JSON.stringify(bodyAs<unknown>(byIdentity)) +
      JSON.stringify(bodyAs<unknown>(byLicense));
    expect(responseText).not.toContain('PP246810');
    expect(responseText).not.toContain('LIC246810');
    expect(responseText).not.toContain('identityDocumentNumberHash');
    expect(responseText).not.toContain('medicalLicenseNumber');
  });

  it('lists audit rows and redacts changes for patient-record entries', async () => {
    const audit = app.get(AuditService);
    const patientId = randomUUID();
    await audit.record({
      userId: systemAdmin.id,
      roleAtTime: 'system_admin',
      hospitalId,
      sessionId: null,
      action: AuditAction.VIEW,
      itemType: AuditItemType.PATIENT,
      itemId: patientId,
      patientId,
      changes: { name: 'PATIENT NAME MUST NOT LEAK' },
      interface: 'system_admin_web',
      device: null,
      ipAddress: null,
    });

    const response = await adminAgent
      .get(`${API}/audit-logs`)
      .query({ hospitalId, userId: systemAdmin.id, action: AuditAction.VIEW })
      .expect(200);
    const auditBody = bodyAs<{
      items: Array<{
        patientId: string | null;
        itemId: string | null;
        itemType: string;
        changes?: unknown;
      }>;
    }>(response);
    const patientEntry = auditBody.items.find(
      (item) => item.patientId === patientId,
    );
    expect(patientEntry).toMatchObject({
      itemId: patientId,
      patientId,
      itemType: AuditItemType.PATIENT,
    });
    expect(patientEntry).not.toHaveProperty('changes');
    expect(JSON.stringify(auditBody)).not.toContain(
      'PATIENT NAME MUST NOT LEAK',
    );
    expect(
      await prisma.auditLog.count({
        where: {
          itemId: patientId,
          action: AuditAction.VIEW,
          userId: systemAdmin.id,
        },
      }),
    ).toBe(1);
  });

  it('adds actor, hospital and target display names without labelling patient records', async () => {
    const audit = app.get(AuditService);
    const hospital = await prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { nameEn: true },
    });
    const base = {
      userId: systemAdmin.id,
      roleAtTime: 'system_admin' as const,
      sessionId: null,
      interface: 'system_admin_web' as const,
      device: null,
      ipAddress: null,
    };
    const patientId = randomUUID();
    await audit.record({
      ...base,
      hospitalId,
      action: AuditAction.ROLE_ADDED,
      itemType: AuditItemType.USER,
      itemId: doctor.id,
      changes: { role: 'hospital_admin', hospitalId },
    });
    await audit.record({
      ...base,
      hospitalId,
      action: AuditAction.UPDATED,
      itemType: AuditItemType.PATIENT,
      itemId: patientId,
      patientId,
      changes: { name: 'PATIENT NAME MUST NOT LEAK' },
    });

    const response = await adminAgent
      .get(`${API}/audit-logs`)
      .query({ hospitalId, userId: systemAdmin.id, limit: 100 })
      .expect(200);
    const body = bodyAs<{
      items: Array<{
        action: string;
        itemId: string | null;
        actorName: string | null;
        hospitalName: string | null;
        targetLabel: string | null;
      }>;
    }>(response);

    const roleEntry = body.items.find(
      (item) =>
        item.action === AuditAction.ROLE_ADDED && item.itemId === doctor.id,
    );
    expect(roleEntry).toMatchObject({
      actorName: 'sys-admin Test',
      hospitalName: hospital.nameEn,
      targetLabel: 'doctor Test',
    });
    const patientEntry = body.items.find((item) => item.itemId === patientId);
    expect(patientEntry).toMatchObject({
      actorName: 'sys-admin Test',
      hospitalName: hospital.nameEn,
      targetLabel: null,
    });
    expect(JSON.stringify(body)).not.toContain('PATIENT NAME MUST NOT LEAK');
  });
});
