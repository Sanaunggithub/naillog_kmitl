import { VersioningType, ValidationPipe } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const PASSWORD = 'ConsentDocumentE2e123';
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64');
type Browser = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type Patient = { id: string; patientHn: string; firstName: string };

function body<T>(response: { body: unknown }): T {
  return response.body as T;
}

describe('Consent document and hospital access log (FR-CON-11/BR-02/09)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let hospitalAId: string;
  let hospitalBId: string;
  let hospitalAName: string;
  let doctor: TestUser;
  let hospitalAdmin: TestUser;
  let systemAdmin: TestUser;
  let doctorA: Browser;
  let doctorB: Browser;
  let hospitalAdminBrowser: Browser;
  let systemAdminBrowser: Browser;
  let signedPatient: Patient;
  let otherHospitalPatient: Patient;
  let signedConsentId: string;
  let signedSignatureKey: string;
  let signedText: string;
  let signedVersion: string;
  let newStatementText: string;
  let testStartedAt: Date;
  const users: TestUser[] = [];
  const patientIds: string[] = [];
  const storage = new InMemoryStorageFake();

  beforeAll(async () => {
    testStartedAt = new Date();
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StorageService)
      .useValue(storage)
      .compile();
    app = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    app.useBodyParser('json', { limit: '1mb' });
    app.useBodyParser('urlencoded', { extended: true, limit: '1mb' });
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

    const hospitals = await prisma.hospital.findMany({
      where: { nameEn: { in: ['Naillog Hospital A', 'Naillog Hospital B'] } },
      select: { id: true, nameEn: true },
    });
    const hospitalA = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital A',
    );
    const hospitalB = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital B',
    );
    if (!hospitalA || !hospitalB) {
      throw new Error('Seed TEST_DATABASE_URL before e2e tests');
    }
    hospitalAId = hospitalA.id;
    hospitalBId = hospitalB.id;
    hospitalAName = hospitalA.nameEn;

    doctor = await createUser('doctor', [
      { hospitalId: hospitalAId, role: 'doctor' },
      { hospitalId: hospitalBId, role: 'doctor' },
    ]);
    hospitalAdmin = await createUser('hospital-admin', [
      { hospitalId: hospitalAId, role: 'hospital_admin' },
    ]);
    systemAdmin = await createUser('system-admin', []);
    const systemEmail = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId: systemAdmin.id },
      select: { id: true },
    });
    await prisma.systemAdminGrant.create({
      data: { userId: systemAdmin.id, emailAddressId: systemEmail.id },
    });

    doctorA = await login(doctor, 'app', hospitalAId);
    doctorB = await login(doctor, 'app', hospitalBId);
    hospitalAdminBrowser = await login(
      hospitalAdmin,
      'hospital-admin',
      hospitalAId,
    );
    systemAdminBrowser = await login(systemAdmin, 'system-admin');

    signedPatient = await createSignedPatient();
    patientIds.push(signedPatient.id);
    const consent = await prisma.patientConsent.findFirstOrThrow({
      where: { patientId: signedPatient.id, hospitalId: hospitalAId },
      orderBy: { consentedAt: 'desc' },
      select: {
        id: true,
        exactStatementText: true,
        signatureFileKey: true,
        version: { select: { versionNumber: true } },
      },
    });
    signedConsentId = consent.id;
    if (!consent.signatureFileKey) {
      throw new Error('Signed consent fixture is missing its signature key');
    }
    signedSignatureKey = consent.signatureFileKey;
    signedText = consent.exactStatementText;
    signedVersion = consent.version.versionNumber;

    otherHospitalPatient = await prisma.patient.create({
      data: {
        hospitalId: hospitalBId,
        patientHn: `CD-${randomUUID().slice(0, 12)}`,
        firstName: `Consent${randomUUID()
          .replaceAll('-', '')
          .replace(/[0-9]/g, 'a')
          .slice(0, 10)}`,
        lastName: 'PatientB',
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
      select: { id: true, patientHn: true, firstName: true },
    });
    patientIds.push(otherHospitalPatient.id);

    newStatementText = `New consent statement ${randomUUID()}`;
    const draftResponse = await hospitalAdminBrowser
      .post(`${API}/hospital-admin/consent/versions`)
      .expect(201);
    const draft = body<{ id: string }>(draftResponse);
    await hospitalAdminBrowser
      .patch(`${API}/hospital-admin/consent/versions/${draft.id}`)
      .send({
        en: newStatementText,
        th: `ข้อความใหม่ ${randomUUID()}`,
      })
      .expect(200);
    await hospitalAdminBrowser
      .post(`${API}/hospital-admin/consent/versions/${draft.id}/publish`)
      .send({ effectiveAt: new Date().toISOString() })
      .expect(201);
  });

  afterAll(async () => {
    if (prisma && users.length) {
      const userIds = users.map(({ id }) => id);
      if (patientIds.length) {
        // Consent snapshots and audit rows are immutable, so fixtures are retired rather than erased.
        await prisma.patient.updateMany({
          where: { id: { in: patientIds }, status: 'active' },
          data: {
            status: 'deleted',
            deletedAt: new Date(),
            deletedBy: hospitalAdmin.id,
            deletionReason: 'E2E fixture cleanup',
          },
        });
      }
      await prisma.userSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.loginAttempt.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.systemAdminGrant.deleteMany({
        where: { userId: { in: userIds } },
      });
      const memberships = await prisma.hospitalMembership.findMany({
        where: { userId: { in: userIds } },
        select: { id: true },
      });
      await prisma.membershipRole.deleteMany({
        where: { membershipId: { in: memberships.map(({ id }) => id) } },
      });
      await prisma.hospitalMembership.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userEmailAddress.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: systemAdmin.id } });
      await prisma.user.updateMany({
        where: { id: { in: [doctor.id, hospitalAdmin.id] } },
        data: { status: 'disabled' },
      });
    }
    storage.objects.clear();
    await app?.close();
  });

  async function createUser(
    label: string,
    roles: Array<{ hospitalId: string; role: string }>,
  ): Promise<TestUser> {
    const unique = randomUUID();
    const email = `consent-document-${label}-${unique}@naillog.test`;
    const user = await prisma.user.create({
      data: {
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        firstName: `Consent${label}${unique.slice(0, 6)}`,
        lastName: 'Tester',
        title: label === 'doctor' ? 'Dr.' : null,
        timeZone: 'Asia/Bangkok',
      },
      select: { id: true },
    });
    const testUser = { id: user.id, email };
    users.push(testUser);
    const emailAddress = await prisma.userEmailAddress.create({
      data: { userId: user.id, email, verifiedAt: new Date() },
      select: { id: true },
    });
    for (const { hospitalId, role } of roles) {
      const membership = await prisma.hospitalMembership.create({
        data: {
          userId: user.id,
          hospitalId,
          emailAddressId: emailAddress.id,
        },
        select: { id: true },
      });
      await prisma.membershipRole.create({
        data: { membershipId: membership.id, role, grantedBy: user.id },
      });
    }
    return testUser;
  }

  async function login(
    user: TestUser,
    route: 'app' | 'hospital-admin' | 'system-admin',
    hospitalId?: string,
  ): Promise<Browser> {
    const browser = request.agent(app.getHttpServer());
    const response = await browser
      .post(`${API}/auth/${route}/login`)
      .send({ identifier: user.email, password: PASSWORD })
      .expect(200);
    const result = body<{
      requiresHospitalChoice?: boolean;
      loginTicket?: string;
    }>(response);
    if (result.requiresHospitalChoice) {
      if (!hospitalId) throw new Error('A hospital must be selected');
      await browser
        .post(`${API}/auth/select-hospital`)
        .send({ loginTicket: result.loginTicket, hospitalId })
        .expect(200);
    }
    return browser;
  }

  async function createSignedPatient(): Promise<Patient> {
    const suffix = randomUUID()
      .replaceAll('-', '')
      .replace(/[0-9]/g, 'a')
      .slice(0, 10);
    const response = await doctorA.post(`${API}/patients`).send({
      patientHn: `CD-${randomUUID().slice(0, 12)}`,
      firstName: `Consent${suffix}`,
      lastName: 'PatientA',
      gender: 'other',
      dateOfBirth: '1984-05-06',
      nationality: 'TH',
      consent: {
        language: 'en',
        signatureImage: PNG,
        signerName: `Consent${suffix} PatientA`,
        signerRole: 'patient',
      },
    });
    if (response.status !== 201) {
      throw new Error(
        `Signed patient setup failed (${response.status}): ${JSON.stringify(response.body)}`,
      );
    }
    return body<Patient>(response);
  }

  it('returns the stored signed copy, preserves the legacy response, and logs one VIEW', async () => {
    const beforeLegacyRead = await prisma.auditLog.count({
      where: {
        hospitalId: hospitalAId,
        patientId: signedPatient.id,
        action: 'VIEW',
        itemType: 'consent',
      },
    });
    const legacyResponse = await doctorA
      .get(`${API}/patients/${signedPatient.id}/consent`)
      .expect(200);
    const legacy = body<Record<string, unknown>>(legacyResponse);
    expect(Object.keys(legacy).sort()).toEqual(
      [
        'status',
        'text',
        'version',
        'language',
        'signer',
        'consentedAt',
        'obtainedBy',
        'withdrawnAt',
        'withdrawalReason',
        'signatureUrl',
      ].sort(),
    );
    expect(legacy).toMatchObject({
      status: 'valid',
      text: signedText,
      version: signedVersion,
    });
    expect(
      await prisma.auditLog.count({
        where: {
          hospitalId: hospitalAId,
          patientId: signedPatient.id,
          action: 'VIEW',
          itemType: 'consent',
        },
      }),
    ).toBe(beforeLegacyRead);

    const beforeDocumentRead = await prisma.auditLog.count({
      where: {
        hospitalId: hospitalAId,
        patientId: signedPatient.id,
        action: 'VIEW',
        itemType: 'consent',
      },
    });
    const presignSpy = jest.spyOn(storage, 'presignedGetUrl');
    const documentResponse = await doctorA
      .get(`${API}/patients/${signedPatient.id}/consent/document`)
      .expect(200);
    expect(presignSpy).toHaveBeenCalledWith(signedSignatureKey, 300);
    presignSpy.mockRestore();
    const document = body<{
      status: string;
      text: string;
      version: string;
      hospitalName: string;
      patient: { name: string; hn: string };
      signer: { name: string; role: string; relationship: string | null };
      obtainedBy: {
        name: string;
        title: string | null;
        role: string;
      };
      signedAt: string;
      signatureUrl: string;
      consentStatus: {
        status: string;
        withdrawnAt: null;
        withdrawalReason: null;
      };
    }>(documentResponse);
    expect(document).toMatchObject({
      status: 'valid',
      text: signedText,
      version: signedVersion,
      hospitalName: hospitalAName,
      patient: {
        name: `${signedPatient.firstName} PatientA`,
        hn: signedPatient.patientHn,
      },
      signer: {
        role: 'patient',
        relationship: null,
      },
      obtainedBy: {
        title: 'Dr.',
        role: 'doctor',
      },
      consentStatus: {
        status: 'valid',
        withdrawnAt: null,
        withdrawalReason: null,
      },
    });
    expect(typeof document.signer.name).toBe('string');
    expect(document.obtainedBy.name).toContain('Tester');
    expect(new Date(document.signedAt).toISOString()).toBe(
      new Date(legacy.consentedAt as string).toISOString(),
    );
    expect(document.text).not.toBe(newStatementText);
    expect(document.signatureUrl).toContain('/presigned/');
    expect(new URL(document.signatureUrl).host).toBe('object-storage.test');
    expect(JSON.stringify(documentResponse.body)).not.toMatch(
      /signatureFileKey|storageKey|fileKey|hospitals\//i,
    );
    expect(
      await prisma.auditLog.count({
        where: {
          hospitalId: hospitalAId,
          patientId: signedPatient.id,
          action: 'VIEW',
          itemType: 'consent',
        },
      }),
    ).toBe(beforeDocumentRead + 1);
    expect(
      await prisma.auditLog.count({
        where: {
          hospitalId: hospitalAId,
          patientId: signedPatient.id,
          itemId: signedConsentId,
          action: 'VIEW',
          itemType: 'consent',
        },
      }),
    ).toBe(1);

    const legacyAfterPublish = await doctorA
      .get(`${API}/patients/${signedPatient.id}/consent`)
      .expect(200);
    expect(legacyAfterPublish.body).toEqual(legacyResponse.body);
    expect(JSON.stringify(legacyAfterPublish.body)).not.toMatch(
      /signatureFileKey|storageKey|fileKey|hospitals\//i,
    );
  });

  it('shows the withdrawal date and reason in the consent document', async () => {
    const reason = `Withdrawal reason ${randomUUID()}`;
    await doctorA
      .post(`${API}/patients/${signedPatient.id}/consent/withdraw`)
      .send({ reason })
      .expect(201);
    const response = await doctorA
      .get(`${API}/patients/${signedPatient.id}/consent/document`)
      .expect(200);
    const withdrawn = body<{
      status: string;
      withdrawalReason: string;
      consentStatus: {
        status: string;
        withdrawalReason: string;
        withdrawnAt: string;
      };
    }>(response);
    expect(withdrawn).toMatchObject({
      status: 'withdrawn',
      withdrawalReason: reason,
      consentStatus: {
        status: 'withdrawn',
        withdrawalReason: reason,
      },
    });
    expect(typeof withdrawn.consentStatus.withdrawnAt).toBe('string');
    expect(Number.isNaN(Date.parse(withdrawn.consentStatus.withdrawnAt))).toBe(
      false,
    );
    expect(JSON.stringify(withdrawn)).not.toMatch(
      /signatureFileKey|storageKey|fileKey|hospitals\//i,
    );
  });

  it('writes one PRINT and one EXPORT audit row with the request context', async () => {
    const printBefore = await prisma.auditLog.count({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: signedPatient.id,
        action: 'PRINT',
        itemType: 'consent',
      },
    });
    await doctorA
      .post(`${API}/patients/${signedPatient.id}/consent/document/print`)
      .send({ format: 'pdf' })
      .expect(204);
    const printRows = await prisma.auditLog.findMany({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: signedPatient.id,
        action: 'PRINT',
        itemType: 'consent',
      },
      select: {
        userId: true,
        roleAtTime: true,
        hospitalId: true,
        itemId: true,
      },
    });
    expect(printRows).toHaveLength(printBefore + 1);
    expect(printRows.at(-1)).toMatchObject({
      userId: doctor.id,
      roleAtTime: 'doctor',
      hospitalId: hospitalAId,
      itemId: signedConsentId,
    });

    const exportBefore = await prisma.auditLog.count({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: signedPatient.id,
        action: 'EXPORT',
        itemType: 'patient',
      },
    });
    await doctorA
      .post(`${API}/patients/${signedPatient.id}/exports`)
      .send({ kind: 'consent' })
      .expect(204);
    const exportRows = await prisma.auditLog.findMany({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: signedPatient.id,
        action: 'EXPORT',
        itemType: 'patient',
      },
      select: {
        userId: true,
        roleAtTime: true,
        hospitalId: true,
        itemId: true,
      },
    });
    expect(exportRows).toHaveLength(exportBefore + 1);
    expect(exportRows.at(-1)).toMatchObject({
      userId: doctor.id,
      roleAtTime: 'doctor',
      hospitalId: hospitalAId,
      itemId: signedPatient.id,
    });
    await doctorA
      .post(`${API}/patients/${signedPatient.id}/exports`)
      .send({ kind: 'unapproved_export_kind' })
      .expect(400);
  });

  it('returns the same 404 across hospitals and denies system admins', async () => {
    const crossHospital = await doctorA.get(
      `${API}/patients/${otherHospitalPatient.id}/consent/document`,
    );
    const missing = await doctorA.get(
      `${API}/patients/${randomUUID()}/consent/document`,
    );
    expect(crossHospital.status).toBe(404);
    expect(crossHospital.body).toEqual(missing.body);
    await systemAdminBrowser
      .get(`${API}/patients/${signedPatient.id}/consent/document`)
      .expect(403);
  });

  it('filters and cursor-pages only this hospital access events', async () => {
    await doctorB
      .post(`${API}/patients/${otherHospitalPatient.id}/exports`)
      .send({ kind: 'patient_summary' })
      .expect(204);
    const from = new Date(testStartedAt.getTime() - 1000).toISOString();
    const to = new Date(Date.now() + 60_000).toISOString();
    const pageOneResponse = await hospitalAdminBrowser
      .get(`${API}/hospital-admin/access-log`)
      .query({
        from,
        to,
        userId: doctor.id,
        patientId: signedPatient.id,
        action: 'VIEW',
        limit: 1,
      })
      .expect(200);
    const pageOne = body<{
      items: Array<{
        id: string;
        userId: string;
        userName: string;
        role: string;
        patientId: string;
        patientName: string;
        patientHn: string;
        action: string;
        occurredAt: string;
        ipAddress: string;
      }>;
      nextCursor: string | null;
    }>(pageOneResponse);
    expect(pageOne.items).toHaveLength(1);
    expect(pageOne.nextCursor).toBeTruthy();
    expect(pageOne.items[0]).toMatchObject({
      userId: doctor.id,
      role: 'doctor',
      patientId: signedPatient.id,
      patientName: `${signedPatient.firstName} PatientA`,
      patientHn: signedPatient.patientHn,
      action: 'VIEW',
    });
    expect(pageOne.items[0].userName).toContain('Tester');
    expect(typeof pageOne.items[0].ipAddress).toBe('string');
    expect(JSON.stringify(pageOneResponse.body)).not.toMatch(
      /signatureFileKey|storageKey|fileKey|hospitals\//i,
    );

    const pageTwoResponse = await hospitalAdminBrowser
      .get(`${API}/hospital-admin/access-log`)
      .query({
        from,
        to,
        userId: doctor.id,
        patientId: signedPatient.id,
        action: 'VIEW',
        limit: 1,
        cursor: pageOne.nextCursor,
      })
      .expect(200);
    const pageTwo = body<typeof pageOne>(pageTwoResponse);
    expect(pageTwo.items).toHaveLength(1);
    expect(pageTwo.items[0].id).not.toBe(pageOne.items[0].id);
    expect(new Date(pageTwo.items[0].occurredAt).getTime()).toBeLessThanOrEqual(
      new Date(pageOne.items[0].occurredAt).getTime(),
    );

    const printResponse = await hospitalAdminBrowser
      .get(`${API}/hospital-admin/access-log`)
      .query({ patientId: signedPatient.id, action: 'PRINT' })
      .expect(200);
    expect(body<{ items: unknown[] }>(printResponse).items).toHaveLength(1);

    const exportResponse = await hospitalAdminBrowser
      .get(`${API}/hospital-admin/access-log`)
      .query({ action: 'EXPORT' })
      .expect(200);
    const hospitalAExports = body<{
      items: Array<{ patientId: string }>;
    }>(exportResponse).items;
    expect(hospitalAExports.map(({ patientId }) => patientId)).toContain(
      signedPatient.id,
    );
    expect(hospitalAExports.map(({ patientId }) => patientId)).not.toContain(
      otherHospitalPatient.id,
    );
    await hospitalAdminBrowser
      .get(`${API}/hospital-admin/access-log`)
      .query({ action: 'CREATED' })
      .expect(400);
    const futureAccessLog = await hospitalAdminBrowser
      .get(`${API}/hospital-admin/access-log`)
      .query({
        from: new Date(Date.now() + 60_000).toISOString(),
        to: new Date(Date.now() + 120_000).toISOString(),
      })
      .expect(200);
    expect(body<{ items: unknown[] }>(futureAccessLog).items).toEqual([]);
    await hospitalAdminBrowser
      .get(`${API}/hospital-admin/access-log`)
      .query({ limit: 101 })
      .expect(400);
    await doctorA.get(`${API}/hospital-admin/access-log`).expect(403);
  });
});
