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
import type { Request } from 'express';
import { AppModule } from '../src/app.module';
import type { AuthContext } from '../src/auth/auth.types';
import { AuditAction } from '../src/audit/audit.constants';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { HospitalAdminService } from '../src/hospital-admin/hospital-admin.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const PASSWORD = 'HospitalAdminPass123';
const IDENTITY_KEY = process.env.NATIONAL_ID_HASH_KEY!;

type TestAgent = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type ApiResponse = { body: unknown };

function bodyAs<T>(response: ApiResponse): T {
  return response.body as T;
}

describe('Hospital admin API (BR-04/05/07/09/17)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: TestUser;
  let otherAdmin: TestUser;
  let doctor: TestUser;
  let secondDoctor: TestUser;
  let staff: TestUser;
  let remoteUser: TestUser;
  let doctorPassport: string;
  let doctorLicense: string;
  let hospitalId: string;
  let otherHospitalId: string;
  let adminAgent: TestAgent;
  let otherHospitalAdminAgent: TestAgent;
  let doctorAgent: TestAgent;
  let staffAgent: TestAgent;
  const users = new Set<string>();
  const hospitals = new Set<string>();
  const sessions = new Set<string>();
  const patients = new Set<string>();
  const consentVersions = new Set<string>();

  async function createUser(
    label: string,
    options: { passport?: string; license?: string } = {},
  ): Promise<TestUser> {
    const email = `${label}-${randomUUID()}@naillog.test`;
    const user = await prisma.user.create({
      data: {
        firstName: label,
        lastName: 'Test',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        identityDocumentType: options.passport ? 'passport' : null,
        identityDocumentNumberHash: options.passport
          ? hashIdentityDocument(options.passport, IDENTITY_KEY)
          : null,
        medicalLicenseNumber: options.license ?? null,
      },
      select: { id: true },
    });
    users.add(user.id);
    await prisma.userEmailAddress.create({
      data: { userId: user.id, email },
    });
    return { id: user.id, email };
  }

  async function createHospital(name: string) {
    const hospital = await prisma.hospital.create({
      data: {
        nameEn: `${name} ${randomUUID()}`,
        address: 'Test address',
        phoneNumber: '+6621234567',
      },
      select: { id: true },
    });
    hospitals.add(hospital.id);
    return hospital.id;
  }

  async function addMembership(
    user: TestUser,
    targetHospitalId: string,
    role: 'hospital_admin' | 'hospital_staff' | 'doctor',
    email = user.email,
  ) {
    let emailAddress = await prisma.userEmailAddress.findFirst({
      where: { userId: user.id, email },
      select: { id: true },
    });
    if (!emailAddress) {
      emailAddress = await prisma.userEmailAddress.create({
        data: { userId: user.id, email },
        select: { id: true },
      });
    }
    const membership = await prisma.hospitalMembership.create({
      data: {
        userId: user.id,
        hospitalId: targetHospitalId,
        emailAddressId: emailAddress.id,
      },
      select: { id: true },
    });
    await prisma.membershipRole.create({
      data: { membershipId: membership.id, role, grantedBy: admin.id },
    });
  }

  async function createAgent(
    user: TestUser,
    targetHospitalId: string,
    authInterface: 'hospital_admin_web' | 'app',
    role: 'hospital_admin' | 'hospital_staff' | 'doctor',
  ): Promise<TestAgent> {
    const sessionId = randomUUID();
    const now = new Date();
    await prisma.userSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        interface: authInterface,
        refreshTokenHash: createHash('sha256')
          .update(randomUUID())
          .digest('hex'),
        keepLoggedIn: true,
        currentHospitalId: targetHospitalId,
        currentRole: role,
        createdAt: now,
        lastActiveAt: now,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      },
    });
    sessions.add(sessionId);
    const token = await app
      .get(JwtService)
      .signAsync({ sub: user.id, sid: sessionId });
    const agent = request.agent(app.getHttpServer());
    agent.jar.setCookie(
      `naillog_access_token=${token}; Path=/; HttpOnly`,
      '127.0.0.1',
      '/',
    );
    return agent;
  }

  async function createConsent(agent: TestAgent) {
    const created = await agent
      .post(`${API}/hospital-admin/consent/versions`)
      .expect(201);
    const version = bodyAs<{ id: string }>(created);
    consentVersions.add(version.id);
    await agent
      .patch(`${API}/hospital-admin/consent/versions/${version.id}`)
      .send({ th: 'ข้อความยินยอม', en: 'Consent statement' })
      .expect(200);
    return version.id;
  }

  async function publishConsent(agent: TestAgent, versionId: string) {
    await agent
      .post(`${API}/hospital-admin/consent/versions/${versionId}/publish`)
      .send({ effectiveAt: new Date().toISOString() })
      .expect(201);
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
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);

    admin = await createUser('ha-admin');
    otherAdmin = await createUser('ha-other-admin');
    doctorPassport = `AB${randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase()}`;
    doctorLicense = `MED${randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase()}`;
    doctor = await createUser('ha-doctor', {
      passport: doctorPassport,
      license: doctorLicense,
    });
    secondDoctor = await createUser('ha-second-doctor', {
      license: `MED${randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase()}`,
    });
    staff = await createUser('ha-staff');
    remoteUser = await createUser('ha-remote-user');
    hospitalId = await createHospital('Hospital Admin A');
    otherHospitalId = await createHospital('Hospital Admin B');

    await addMembership(admin, hospitalId, 'hospital_admin');
    await addMembership(otherAdmin, hospitalId, 'hospital_admin');
    await addMembership(
      otherAdmin,
      otherHospitalId,
      'hospital_admin',
      `private-${randomUUID()}@naillog.test`,
    );
    await addMembership(doctor, hospitalId, 'doctor');
    await addMembership(secondDoctor, hospitalId, 'doctor');
    await addMembership(staff, hospitalId, 'hospital_staff');
    await addMembership(remoteUser, otherHospitalId, 'doctor');

    adminAgent = await createAgent(
      admin,
      hospitalId,
      'hospital_admin_web',
      'hospital_admin',
    );
    otherHospitalAdminAgent = await createAgent(
      otherAdmin,
      otherHospitalId,
      'hospital_admin_web',
      'hospital_admin',
    );
    doctorAgent = await createAgent(doctor, hospitalId, 'app', 'doctor');
    staffAgent = await createAgent(staff, hospitalId, 'app', 'hospital_staff');
  });

  afterAll(async () => {
    if (prisma) {
      if (patients.size) {
        await prisma.patientConsent.deleteMany({
          where: { patientId: { in: [...patients] } },
        });
        await prisma.patient.deleteMany({
          where: { id: { in: [...patients] } },
        });
      }
      if (consentVersions.size) {
        await prisma.consentStatementVersion.updateMany({
          where: {
            id: { in: [...consentVersions] },
            status: 'published',
          },
          data: { status: 'superseded', supersededAt: new Date() },
        });
        await prisma.consentStatementTranslation.deleteMany({
          where: {
            consentStatementVersionId: { in: [...consentVersions] },
          },
        });
        await prisma.consentStatementVersion.deleteMany({
          where: { id: { in: [...consentVersions] } },
        });
      }
      if (sessions.size) {
        await prisma.userSession.deleteMany({
          where: { id: { in: [...sessions] } },
        });
      }
      if (users.size) {
        const ids = [...users];
        await prisma.userNotification.deleteMany({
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
              ...(hospitals.size
                ? [{ hospitalId: { in: [...hospitals] } }]
                : []),
            ],
          },
        });
        await prisma.userEmailAddress.deleteMany({
          where: { userId: { in: ids } },
        });
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
      }
      if (hospitals.size) {
        await prisma.hospital.deleteMany({
          where: { id: { in: [...hospitals] } },
        });
      }
    }
    await app?.close();
  });

  it('restricts every route to hospital admins on the hospital-admin interface', async () => {
    const paths = [
      ['get', `${API}/hospital-admin/users`],
      ['get', `${API}/hospital-admin/users/${doctor.id}`],
      ['patch', `${API}/hospital-admin/users/${doctor.id}`],
      ['post', `${API}/hospital-admin/users/${doctor.id}/roles`],
      ['delete', `${API}/hospital-admin/users/${doctor.id}/roles/doctor`],
      ['get', `${API}/hospital-admin/consent/versions`],
      ['get', `${API}/hospital-admin/consent/versions/${randomUUID()}`],
      ['post', `${API}/hospital-admin/consent/versions`],
      ['patch', `${API}/hospital-admin/consent/versions/${randomUUID()}`],
      ['get', `${API}/hospital-admin/consent/versions/${randomUUID()}/preview`],
      [
        'post',
        `${API}/hospital-admin/consent/versions/${randomUUID()}/publish`,
      ],
      [
        'get',
        `${API}/hospital-admin/consent/versions/${randomUUID()}/outdated-patients`,
      ],
      ['get', `${API}/hospital-admin/hospital`],
      ['get', `${API}/hospital-admin/audit-logs`],
    ] as const;
    for (const agent of [doctorAgent, staffAgent]) {
      for (const [method, path] of paths) {
        const call =
          method === 'get'
            ? agent.get(path)
            : method === 'post'
              ? agent.post(path).send({})
              : method === 'patch'
                ? agent.patch(path).send({})
                : agent.delete(path);
        await call.expect(403);
      }
    }
  });

  it('scopes user lists, details, and updates to the current hospital', async () => {
    const detail = await adminAgent
      .get(`${API}/hospital-admin/users/${otherAdmin.id}`)
      .expect(200);
    const detailBody = bodyAs<{
      emailAtThisHospital: string;
      otherHospitalMembershipCount: number;
    }>(detail);
    expect(detailBody.emailAtThisHospital).toBe(otherAdmin.email);
    expect(detailBody.otherHospitalMembershipCount).toBe(1);
    expect(JSON.stringify(detail.body)).not.toContain('private-');

    const remoteEmail = await prisma.hospitalMembership.findFirstOrThrow({
      where: { userId: otherAdmin.id, hospitalId: otherHospitalId },
      select: { email: { select: { email: true } } },
    });
    const privateSearch = await adminAgent
      .get(`${API}/hospital-admin/users`)
      .query({ search: remoteEmail.email.email })
      .expect(200);
    expect(bodyAs<{ items: unknown[] }>(privateSearch).items).toHaveLength(0);

    await adminAgent
      .get(`${API}/hospital-admin/users/${remoteUser.id}`)
      .expect(404);

    await adminAgent
      .patch(`${API}/hospital-admin/users/${otherAdmin.id}`)
      .send({ emailAtThisHospital: `updated-${randomUUID()}@naillog.test` })
      .expect(200);
    const unchangedRemoteEmail =
      await prisma.hospitalMembership.findFirstOrThrow({
        where: { userId: otherAdmin.id, hospitalId: otherHospitalId },
        select: { email: { select: { email: true } } },
      });
    expect(unchangedRemoteEmail.email.email).toBe(remoteEmail.email.email);
    expect(
      await prisma.auditLog.findFirst({
        where: {
          hospitalId,
          itemId: otherAdmin.id,
          action: AuditAction.UPDATED,
        },
        select: { id: true },
      }),
    ).not.toBeNull();
  });

  it('rejects duplicate active email, identity, and license values generically', async () => {
    for (const [userId, value] of [
      [staff.id, doctor.email],
      [staff.id, doctorPassport],
      [secondDoctor.id, doctorLicense],
    ] as const) {
      const body =
        value === doctor.email
          ? { emailAtThisHospital: value }
          : value.startsWith('MED')
            ? { medicalLicenseNumber: value }
            : {
                identityDocumentType: 'passport',
                identityDocumentNumber: value,
              };
      const response = await adminAgent
        .patch(`${API}/hospital-admin/users/${userId}`)
        .send(body)
        .expect(409);
      expect(bodyAs<{ code: string }>(response).code).toBe(
        'DUPLICATE_IDENTIFIER',
      );
      expect(JSON.stringify(response.body)).not.toContain(value);
    }
  });

  it('protects administrator roles and audits successful role changes', async () => {
    const selfRemoval = await adminAgent
      .delete(`${API}/hospital-admin/users/${admin.id}/roles/hospital_admin`)
      .expect(409);
    expect(bodyAs<{ code: string }>(selfRemoval).code).toBe(
      'CANNOT_REMOVE_OWN_ADMIN',
    );

    const adminMembership = await prisma.hospitalMembership.findFirstOrThrow({
      where: { userId: admin.id, hospitalId },
      select: { id: true },
    });
    const adminRole = await prisma.membershipRole.findFirstOrThrow({
      where: {
        membershipId: adminMembership.id,
        role: 'hospital_admin',
        revokedAt: null,
      },
      select: { id: true },
    });
    await prisma.membershipRole.update({
      where: { id: adminRole.id },
      data: { revokedAt: new Date(), revokedBy: admin.id },
    });
    try {
      const context: AuthContext = {
        userId: admin.id,
        sessionId: randomUUID(),
        interface: 'hospital_admin_web',
        hospitalId,
        role: 'hospital_admin',
      };
      await expect(
        app
          .get(HospitalAdminService)
          .removeRole(
            context,
            {} as Request,
            hospitalId,
            otherAdmin.id,
            'hospital_admin',
            true,
          ),
      ).rejects.toMatchObject({
        response: { code: 'LAST_HOSPITAL_ADMIN' },
      });
    } finally {
      await prisma.membershipRole.update({
        where: { id: adminRole.id },
        data: { revokedAt: null, revokedBy: null },
      });
    }

    const noConfirm = await adminAgent
      .delete(`${API}/hospital-admin/users/${staff.id}/roles/hospital_staff`)
      .expect(409);
    expect(bodyAs<{ code: string }>(noConfirm).code).toBe(
      'ROLE_REMOVAL_CONFIRMATION_REQUIRED',
    );

    await adminAgent
      .post(`${API}/hospital-admin/users/${staff.id}/roles`)
      .send({ role: 'doctor' })
      .expect(201);
    await adminAgent
      .delete(`${API}/hospital-admin/users/${staff.id}/roles/hospital_staff`)
      .send({ confirm: true })
      .expect(200);

    const actions = await prisma.auditLog.findMany({
      where: {
        itemId: staff.id,
        hospitalId,
        action: { in: [AuditAction.ROLE_ADDED, AuditAction.ROLE_REMOVED] },
      },
      select: { action: true },
    });
    expect(actions.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        AuditAction.ROLE_ADDED,
        AuditAction.ROLE_REMOVED,
      ]),
    );
  });

  it('creates drafts, publishes translations, and makes published versions immutable', async () => {
    const settingsBefore = await adminAgent
      .get(`${API}/hospital-admin/hospital`)
      .expect(200);
    expect(
      bodyAs<{ warningNoPublishedConsent: boolean }>(settingsBefore)
        .warningNoPublishedConsent,
    ).toBe(true);

    const firstId = await createConsent(adminAgent);
    const preview = await adminAgent
      .get(`${API}/hospital-admin/consent/versions/${firstId}/preview`)
      .expect(200);
    expect(
      bodyAs<{ translations: { th: string; en: string } }>(preview)
        .translations,
    ).toEqual({ th: 'ข้อความยินยอม', en: 'Consent statement' });
    await publishConsent(adminAgent, firstId);

    const patient = await adminAgent
      .post(`${API}/patients`)
      .send({
        patientHn: `HA-${randomUUID().slice(0, 8)}`,
        firstName: 'Patient',
        lastName: 'ConsentTest',
      })
      .expect(201);
    patients.add(bodyAs<{ id: string }>(patient).id);

    await adminAgent
      .patch(`${API}/hospital-admin/consent/versions/${firstId}`)
      .send({ en: 'Changed after publication' })
      .expect(409);

    const secondId = await createConsent(adminAgent);
    await publishConsent(adminAgent, secondId);
    const [first, second] = await Promise.all([
      prisma.consentStatementVersion.findUniqueOrThrow({
        where: { id: firstId },
        select: { status: true },
      }),
      prisma.consentStatementVersion.findUniqueOrThrow({
        where: { id: secondId },
        select: { status: true },
      }),
    ]);
    expect(first.status).toBe('superseded');
    expect(second.status).toBe('published');
    expect(
      bodyAs<{ warningNoPublishedConsent: boolean }>(
        await adminAgent.get(`${API}/hospital-admin/hospital`).expect(200),
      ).warningNoPublishedConsent,
    ).toBe(false);

    const consentAudits = await prisma.auditLog.count({
      where: { hospitalId, itemId: { in: [firstId, secondId] } },
    });
    expect(consentAudits).toBeGreaterThanOrEqual(5);
  });

  it('blocks patient creation without a published statement and allows it afterward', async () => {
    const payload = {
      patientHn: `HB-${randomUUID().slice(0, 8)}`,
      firstName: 'Patient',
      lastName: 'BeforePublish',
    };
    const blocked = await otherHospitalAdminAgent
      .post(`${API}/patients`)
      .send(payload)
      .expect(409);
    expect(bodyAs<{ code: string }>(blocked).code).toBe(
      'CONSENT_NOT_PUBLISHED',
    );

    const versionId = await createConsent(otherHospitalAdminAgent);
    await publishConsent(otherHospitalAdminAgent, versionId);
    const created = await otherHospitalAdminAgent
      .post(`${API}/patients`)
      .send({ ...payload, patientHn: `HB-${randomUUID().slice(0, 8)}` })
      .expect(201);
    patients.add(bodyAs<{ id: string }>(created).id);
  });

  it('returns only audit entries for the current hospital', async () => {
    const versionId = await createConsent(otherHospitalAdminAgent);
    const otherHospitalAudit = await prisma.auditLog.findFirstOrThrow({
      where: { hospitalId: otherHospitalId, itemId: versionId },
      select: { id: true },
    });
    const currentHospitalLogs = await adminAgent
      .get(`${API}/hospital-admin/audit-logs`)
      .expect(200);
    const ids = bodyAs<{ items: Array<{ id: string; hospitalId: string }> }>(
      currentHospitalLogs,
    ).items;
    expect(
      ids.every(
        ({ hospitalId: itemHospitalId }) => itemHospitalId === hospitalId,
      ),
    ).toBe(true);
    expect(ids.some(({ id }) => id === otherHospitalAudit.id.toString())).toBe(
      false,
    );
    const otherHospitalLogs = await otherHospitalAdminAgent
      .get(`${API}/hospital-admin/audit-logs`)
      .expect(200);
    expect(
      bodyAs<{ items: Array<{ id: string }> }>(otherHospitalLogs).items.some(
        ({ id }) => id === otherHospitalAudit.id.toString(),
      ),
    ).toBe(true);
  });
  it('returns readable names scoped to the current hospital (BR-02/04/09)', async () => {
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientHn: `HL-${randomUUID().slice(0, 8)}`,
        firstName: 'Label',
        lastName: 'Patient',
        createdBy: admin.id,
        createdByRole: 'hospital_admin',
      },
      select: { id: true, patientHn: true },
    });
    patients.add(patient.id);
    const foreignPatient = await prisma.patient.create({
      data: {
        hospitalId: otherHospitalId,
        patientHn: `HL-${randomUUID().slice(0, 8)}`,
        firstName: 'Foreign',
        lastName: 'Patient',
        createdBy: otherAdmin.id,
        createdByRole: 'hospital_admin',
      },
      select: { id: true },
    });
    patients.add(foreignPatient.id);

    const base = {
      userId: admin.id,
      roleAtTime: 'hospital_admin',
      hospitalId,
      interface: 'hospital_admin_web',
    };
    const [userRow, patientRow, noteRow, hospitalRow, foreignRow] =
      await Promise.all([
        prisma.auditLog.create({
          data: {
            ...base,
            action: 'UPDATED',
            itemType: 'user',
            itemId: doctor.id,
          },
        }),
        prisma.auditLog.create({
          data: {
            ...base,
            action: 'UPDATED',
            itemType: 'patient',
            itemId: patient.id,
            patientId: patient.id,
          },
        }),
        prisma.auditLog.create({
          data: {
            ...base,
            action: 'UPDATED',
            itemType: 'note',
            itemId: randomUUID(),
            patientId: patient.id,
          },
        }),
        prisma.auditLog.create({
          data: {
            ...base,
            action: 'UPDATED',
            itemType: 'hospital',
            itemId: hospitalId,
          },
        }),
        prisma.auditLog.create({
          data: {
            ...base,
            action: 'UPDATED',
            itemType: 'patient',
            itemId: foreignPatient.id,
            patientId: foreignPatient.id,
          },
        }),
      ]);

    const response = await adminAgent
      .get(`${API}/hospital-admin/audit-logs?limit=100`)
      .expect(200);
    const items = bodyAs<{
      items: Array<{
        id: string;
        actorName: string | null;
        targetLabel: string | null;
        patientLabel: string | null;
      }>;
    }>(response).items;
    const find = (id: bigint) => {
      const item = items.find((entry) => entry.id === id.toString());
      if (!item) throw new Error(`audit row ${id.toString()} not returned`);
      return item;
    };
    const patientLabel = `Label Patient · HN ${patient.patientHn}`;

    expect(find(userRow.id)).toMatchObject({
      actorName: 'ha-admin Test',
      targetLabel: 'ha-doctor Test',
      patientLabel: null,
    });
    expect(find(patientRow.id)).toMatchObject({
      targetLabel: patientLabel,
      patientLabel,
    });
    expect(find(noteRow.id)).toMatchObject({
      targetLabel: null,
      patientLabel,
    });
    expect(find(hospitalRow.id).targetLabel).toMatch(/^Hospital Admin A /);
    expect(find(foreignRow.id)).toMatchObject({
      targetLabel: null,
      patientLabel: null,
    });
    expect(JSON.stringify(items)).not.toContain('Foreign');
  });
});
