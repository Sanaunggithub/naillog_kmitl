import { VersioningType, ValidationPipe } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditAction } from '../src/audit/audit.constants';
import { AuditService } from '../src/audit/audit.service';
import type { AuditEntry } from '../src/audit/audit.types';
import { ConsentService } from '../src/consent/consent.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const PASSWORD = 'Password123';
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString('base64');

type TestUser = { id: string; email: string };
type Browser = ReturnType<typeof request.agent>;
type PatientResponse = {
  id: string;
  patientHn: string;
  firstName: string;
  lastName: string;
  consentStatus: string;
  updatedAt: string;
};
type PatientListResponse = {
  items: Array<{ id: string; hidden?: boolean }>;
  nextCursor: string | null;
};

function responseBody<T>(response: { body: unknown }): T {
  return response.body as T;
}

describe('Patients and consent (real PostgreSQL; BR-02/07/09/10/12/17)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let audit: AuditService;
  let consent: ConsentService;
  let systemAdmin: TestUser;
  let hospitalAdmin: TestUser;
  let doctor: TestUser;
  let staff: TestUser;
  let multi: TestUser;
  let noConsentDoctor: TestUser | undefined;
  let hospitalA: { id: string };
  let hospitalB: { id: string };
  let noConsentHospitalId: string | undefined;
  let noConsentMembershipId: string | undefined;
  let noConsentRoleId: string | undefined;
  let testSuiteStartedAt = new Date();
  let baselineSessionIds = new Set<string>();
  const createdPatientIds = new Set<string>();
  const storage = new InMemoryStorageFake();
  const storedObjects = storage.objects;
  let removeObjectSpy: jest.SpyInstance;

  beforeAll(async () => {
    testSuiteStartedAt = new Date();
    removeObjectSpy = jest.spyOn(storage, 'removeObject');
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
    audit = app.get(AuditService);
    consent = app.get(ConsentService);

    const addresses = await prisma.userEmailAddress.findMany({
      where: {
        email: {
          in: [
            'sysadmin@naillog.test',
            'admin-a@naillog.test',
            'doctor-a@naillog.test',
            'staff-a@naillog.test',
            'multi-a@naillog.test',
          ],
        },
      },
      select: { email: true, userId: true },
    });
    const byEmail = new Map(
      addresses.map(({ email, userId }) => [email, userId]),
    );
    const requireUser = (email: string): TestUser => {
      const id = byEmail.get(email);
      if (!id) throw new Error('Seed TEST_DATABASE_URL before e2e tests');
      return { id, email };
    };
    systemAdmin = requireUser('sysadmin@naillog.test');
    hospitalAdmin = requireUser('admin-a@naillog.test');
    doctor = requireUser('doctor-a@naillog.test');
    staff = requireUser('staff-a@naillog.test');
    multi = requireUser('multi-a@naillog.test');

    const hospitals = await prisma.hospital.findMany({
      where: { nameEn: { in: ['Naillog Hospital A', 'Naillog Hospital B'] } },
      select: { id: true, nameEn: true },
    });
    hospitalA = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital A',
    )!;
    hospitalB = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital B',
    )!;
    if (!hospitalA || !hospitalB) {
      throw new Error('Seed TEST_DATABASE_URL before e2e tests');
    }

    const existingSessions = await prisma.userSession.findMany({
      where: {
        userId: {
          in: [systemAdmin.id, hospitalAdmin.id, doctor.id, staff.id, multi.id],
        },
      },
      select: { id: true },
    });
    baselineSessionIds = new Set(existingSessions.map(({ id }) => id));
  });

  afterAll(async () => {
    if (prisma && systemAdmin) {
      const seededUserIds = [
        systemAdmin.id,
        hospitalAdmin.id,
        doctor.id,
        staff.id,
        multi.id,
      ];
      await prisma.userSession.deleteMany({
        where: {
          userId: { in: seededUserIds },
          ...(baselineSessionIds.size
            ? { id: { notIn: [...baselineSessionIds] } }
            : {}),
        },
      });
      await prisma.loginAttempt.deleteMany({
        where: {
          userId: { in: seededUserIds },
          attemptedAt: { gte: testSuiteStartedAt },
        },
      });

      const patientsCreatedDuringSuite = await prisma.patient.findMany({
        where: {
          hospitalId: { in: [hospitalA.id, hospitalB.id] },
          createdBy: { in: [doctor.id, hospitalAdmin.id, multi.id] },
          status: 'active',
          OR: [
            { createdAt: { gte: testSuiteStartedAt } },
            { patientHn: { startsWith: 'HN-' } },
            { patientHn: { startsWith: 'B-' } },
            { patientHn: { startsWith: 'CROSS-' } },
            { patientHn: { startsWith: 'DUP-' } },
            { patientHn: { startsWith: 'Pag' } },
            { patientHn: { startsWith: 'Page' } },
            { patientHn: { startsWith: 'TH-' } },
          ],
        },
        select: { id: true, hospitalId: true, status: true },
      });
      const patientIds = [
        ...new Set([
          ...createdPatientIds,
          ...patientsCreatedDuringSuite.map(({ id }) => id),
        ]),
      ];
      if (patientIds.length) {
        const patientFilter = { patientId: { in: patientIds } };
        // Consent snapshots are immutable; retain them and soft-delete their test patients.
        await prisma.noteVersion.deleteMany({
          where: { note: { photoLog: patientFilter } },
        });
        await prisma.note.deleteMany({
          where: { photoLog: patientFilter },
        });
        await prisma.photo.deleteMany({ where: patientFilter });
        await prisma.photoLog.deleteMany({ where: patientFilter });
        await prisma.patientPhoto.deleteMany({ where: patientFilter });
        await prisma.patientDiagnosisHistory.deleteMany({
          where: patientFilter,
        });
        await prisma.userTagAssignment.deleteMany({ where: patientFilter });
        await prisma.userHiddenPatient.deleteMany({ where: patientFilter });

        const patientRows = await prisma.patient.findMany({
          where: { id: { in: patientIds } },
          select: { id: true, hospitalId: true, status: true },
        });
        const activePatientsA = patientRows.filter(
          (patient) =>
            patient.hospitalId === hospitalA.id && patient.status === 'active',
        );
        const activePatientsB = patientRows.filter(
          (patient) =>
            patient.hospitalId === hospitalB.id && patient.status === 'active',
        );
        if (activePatientsA.length) {
          const adminBrowser = await browserFor(
            hospitalAdmin,
            'hospital-admin',
            hospitalA.id,
          );
          for (const patient of activePatientsA) {
            await adminBrowser
              .delete(`${API}/patients/${patient.id}`)
              .send({ reason: 'E2E test cleanup' })
              .expect(200);
          }
        }
        if (activePatientsB.length) {
          const adminBrowser = await browserFor(
            multi,
            'hospital-admin',
            hospitalB.id,
          );
          for (const patient of activePatientsB) {
            await adminBrowser
              .delete(`${API}/patients/${patient.id}`)
              .send({ reason: 'E2E test cleanup' })
              .expect(200);
          }
        }
      }

      if (noConsentDoctor) {
        await prisma.userSession.deleteMany({
          where: { userId: noConsentDoctor.id },
        });
        await prisma.loginAttempt.deleteMany({
          where: {
            userId: noConsentDoctor.id,
            attemptedAt: { gte: testSuiteStartedAt },
          },
        });
      }
      if (noConsentRoleId) {
        await prisma.membershipRole.deleteMany({
          where: { id: noConsentRoleId },
        });
      }
      if (noConsentMembershipId) {
        await prisma.hospitalMembership.deleteMany({
          where: { id: noConsentMembershipId },
        });
      }
      if (noConsentDoctor) {
        await prisma.userEmailAddress.deleteMany({
          where: { userId: noConsentDoctor.id },
        });
        await prisma.user.deleteMany({ where: { id: noConsentDoctor.id } });
      }
      if (noConsentHospitalId) {
        await prisma.hospital.deleteMany({
          where: { id: noConsentHospitalId },
        });
      }
    }
    await app?.close();
  });

  function patientBody(overrides: Record<string, unknown> = {}) {
    return {
      patientHn: `HN-${randomUUID().slice(0, 8)}`,
      firstName: 'Patient',
      lastName: `Test${lettersOnly(randomUUID().slice(0, 6))}`,
      gender: 'other',
      dateOfBirth: '1984-05-06',
      nationality: 'TH',
      ...overrides,
    };
  }

  function consentBody(overrides: Record<string, unknown> = {}) {
    return {
      language: 'en',
      signatureImage: PNG,
      signerName: 'Patient Test',
      signerRole: 'patient',
      ...overrides,
    };
  }

  async function login(
    email: string,
    route: string,
    hospitalId?: string,
  ): Promise<Browser> {
    const browser = request.agent(app.getHttpServer());
    const response = await browser
      .post(`${API}/auth/${route}/login`)
      .send({ identifier: email, password: PASSWORD })
      .expect(200);
    const body = responseBody<{
      requiresHospitalChoice?: boolean;
      loginTicket?: string;
    }>(response);
    if (body.requiresHospitalChoice) {
      if (!hospitalId) throw new Error('A hospital must be selected');
      await browser
        .post(`${API}/auth/select-hospital`)
        .send({ loginTicket: body.loginTicket, hospitalId })
        .expect(200);
    }
    return browser;
  }

  async function browserFor(
    user: TestUser,
    role: 'app' | 'hospital-admin' | 'system-admin' = 'app',
    hospitalId = hospitalA.id,
  ) {
    return login(
      user.email,
      role,
      role === 'system-admin' ? undefined : hospitalId,
    );
  }

  async function createSignedPatient(
    browser: Browser,
    body: Record<string, unknown> = patientBody(),
    signedConsent = consentBody(),
  ): Promise<PatientResponse> {
    const response = await browser
      .post(`${API}/patients`)
      .send({ ...body, consent: signedConsent })
      .expect(201);
    const patient = responseBody<PatientResponse>(response);
    createdPatientIds.add(patient.id);
    return patient;
  }

  it('serves the current published statement in both languages', async () => {
    const browser = await browserFor(doctor);
    const response = await browser.get(`${API}/consent/current`).expect(200);
    const body = responseBody<{
      version: number;
      translations: { th: string; en: string };
      hospitalId?: string;
    }>(response);
    expect(body.version).toBeDefined();
    expect(typeof body.translations.th).toBe('string');
    expect(typeof body.translations.en).toBe('string');
    expect(body).not.toHaveProperty('hospitalId');
  });

  it('creates a patient, immutable consent snapshot and audit rows atomically', async () => {
    const browser = await browserFor(doctor);
    const patient = await createSignedPatient(browser);
    expect(patient.consentStatus).toBe('valid');
    expect(JSON.stringify(patient)).not.toMatch(/hash|fileKey|storageKey/i);

    const row = await prisma.patientConsent.findFirstOrThrow({
      where: { patientId: patient.id, hospitalId: hospitalA.id },
      select: {
        exactStatementText: true,
        statementTextSha256: true,
        signatureFileKey: true,
        status: true,
        languageCode: true,
        version: { select: { versionNumber: true } },
      },
    });
    expect(row).toMatchObject({
      status: 'valid',
      languageCode: 'en',
    });
    expect(typeof row.exactStatementText).toBe('string');
    expect(row.statementTextSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(row.signatureFileKey).toMatch(
      new RegExp(
        `^hospitals/${hospitalA.id}/patients/${patient.id}/consent/[0-9a-f-]+\\.png$`,
      ),
    );
    expect(storedObjects.has(row.signatureFileKey!)).toBe(true);

    const rows = await prisma.auditLog.findMany({
      where: { hospitalId: hospitalA.id, patientId: patient.id },
      select: { action: true, itemType: true },
    });
    expect(rows).toEqual(
      expect.arrayContaining([
        { action: AuditAction.CREATED, itemType: 'patient' },
        { action: AuditAction.CREATED, itemType: 'consent' },
      ]),
    );
    expect(JSON.stringify(rows)).not.toMatch(
      /signatureFileKey|statementTextSha256/i,
    );
  });

  it('accepts a signature image within the 500 KB limit', async () => {
    const browser = await browserFor(doctor);
    const image = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      Buffer.alloc(400 * 1024 - 8),
    ]).toString('base64');
    const patient = await createSignedPatient(
      browser,
      patientBody(),
      consentBody({ signatureImage: image }),
    );
    expect(patient.consentStatus).toBe('valid');
  });

  it('rolls back patient, consent and audit writes and removes the signature on failure', async () => {
    const browser = await browserFor(doctor);
    const body = patientBody();
    const auditRowsBefore = await prisma.auditLog.count({
      where: {
        hospitalId: hospitalA.id,
        itemType: { in: ['patient', 'consent'] },
        action: AuditAction.CREATED,
      },
    });
    const spy = jest
      .spyOn(audit, 'record')
      .mockImplementation((entry: AuditEntry) => {
        if (
          entry.itemType === 'patient' &&
          entry.action === AuditAction.CREATED
        ) {
          return Promise.reject(new Error('forced audit failure'));
        }
        return Promise.resolve();
      });

    await browser
      .post(`${API}/patients`)
      .send({ ...body, consent: consentBody() })
      .expect(500);
    spy.mockRestore();

    expect(
      await prisma.patient.findFirst({
        where: { hospitalId: hospitalA.id, patientHn: body.patientHn },
      }),
    ).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: {
          hospitalId: hospitalA.id,
          itemType: { in: ['patient', 'consent'] },
          action: AuditAction.CREATED,
        },
      }),
    ).toBe(auditRowsBefore);
    expect(removeObjectSpy).toHaveBeenCalled();
  });

  it('enforces hospital-scoped HN uniqueness, duplicate warnings and confirmation', async () => {
    const doctorBrowser = await browserFor(doctor);
    const multiBrowser = await browserFor(multi, 'app', hospitalB.id);
    const sameHn = `CROSS-${randomUUID().slice(0, 8)}`;
    const sameName = `Twin${lettersOnly(randomUUID().slice(0, 6))}`;
    const aPatient = await createSignedPatient(
      doctorBrowser,
      patientBody({
        patientHn: sameHn,
        firstName: sameName,
        lastName: 'Duplicate',
        dateOfBirth: '1990-01-02',
      }),
    );
    const bPatient = await createSignedPatient(
      multiBrowser,
      patientBody({
        patientHn: sameHn,
        firstName: sameName,
        lastName: 'Duplicate',
        dateOfBirth: '1990-01-02',
      }),
    );
    expect(aPatient.id).not.toBe(bPatient.id);

    const hnConflict = await doctorBrowser
      .post(`${API}/patients`)
      .send({ ...patientBody({ patientHn: sameHn }), consent: consentBody() })
      .expect(409);
    expect(responseBody<Record<string, unknown>>(hnConflict)).toMatchObject({
      code: 'HN_EXISTS',
      existingPatientId: aPatient.id,
    });

    const duplicateBody = patientBody({
      patientHn: `DUP-${randomUUID().slice(0, 8)}`,
      firstName: sameName,
      lastName: 'Duplicate',
      dateOfBirth: '1990-01-02',
    });
    const duplicateConflict = await doctorBrowser
      .post(`${API}/patients`)
      .send({ ...duplicateBody, consent: consentBody() })
      .expect(409);
    expect(
      responseBody<Record<string, unknown>>(duplicateConflict),
    ).toMatchObject({
      code: 'POSSIBLE_DUPLICATE',
      matchingPatients: [expect.objectContaining({ id: aPatient.id })],
    });

    const confirmed = await doctorBrowser
      .post(`${API}/patients`)
      .send({
        ...duplicateBody,
        confirmDuplicate: true,
        consent: consentBody(),
      })
      .expect(201);
    const confirmedPatient = responseBody<PatientResponse>(confirmed);
    createdPatientIds.add(confirmedPatient.id);
    expect(confirmedPatient.id).toBeDefined();
  });

  it('assigns automatic HNs in sequence when none is given, without clashes (BR-12)', async () => {
    const doctorBrowser = await browserFor(doctor);
    const autoHn = /^\d{6,}$/;
    const autoBody = () => {
      const body: Record<string, unknown> = patientBody({
        firstName: `Auto${lettersOnly(randomUUID().slice(0, 6))}`,
      });
      delete body.patientHn;
      return body;
    };

    const preview = responseBody<{ patientHn: string }>(
      await doctorBrowser.get(`${API}/patients/next-hn`).expect(200),
    ).patientHn;
    expect(preview).toMatch(autoHn);

    const first = await createSignedPatient(doctorBrowser, autoBody());
    expect(first.patientHn).toBe(preview);

    const blank = await createSignedPatient(doctorBrowser, {
      ...autoBody(),
      patientHn: '  ',
    });
    const concurrent = await Promise.all(
      [0, 1, 2].map(() => createSignedPatient(doctorBrowser, autoBody())),
    );
    const numbers = [first, blank, ...concurrent].map((patient) => {
      expect(patient.patientHn).toMatch(autoHn);
      return Number(patient.patientHn);
    });
    expect(new Set(numbers).size).toBe(5);
    expect(Math.max(...numbers) - Math.min(...numbers)).toBe(4);

    // An earlier year-suffixed HN (000123-69) still counts: numbering
    // continues after it instead of reusing its number.
    const suffixedNumber = Math.max(...numbers) + 10;
    await createSignedPatient(
      doctorBrowser,
      patientBody({
        patientHn: `${String(suffixedNumber).padStart(6, '0')}-69`,
      }),
    );
    const afterSuffixed = await createSignedPatient(doctorBrowser, autoBody());
    expect(afterSuffixed.patientHn).toBe(
      String(suffixedNumber + 1).padStart(6, '0'),
    );

    // Typed HNs are still accepted as before.
    const typedHn = `OLD-${randomUUID().slice(0, 8)}`;
    const typed = await createSignedPatient(
      doctorBrowser,
      patientBody({ patientHn: typedHn }),
    );
    expect(typed.patientHn).toBe(typedHn);
  });

  it('searches by partial names, HN and Thai text and pages with a stable cursor', async () => {
    const browser = await browserFor(doctor);
    const prefix = `Pag${lettersOnly(randomUUID().slice(0, 6))}`;
    const created = await Promise.all(
      ['Alpha', 'Beta', 'Gamma'].map((lastName) =>
        createSignedPatient(
          browser,
          patientBody({
            patientHn: `${prefix}-${lastName}`,
            firstName: prefix,
            lastName,
          }),
        ),
      ),
    );
    const partialName = await browser
      .get(`${API}/patients`)
      .query({ search: prefix.slice(1, 5), sort: 'name' })
      .expect(200);
    expect(
      responseBody<PatientListResponse>(partialName).items.map(({ id }) => id),
    ).toEqual(expect.arrayContaining(created.map(({ id }) => id)));

    const byHn = await browser
      .get(`${API}/patients`)
      .query({ search: created[0].patientHn.slice(-5) })
      .expect(200);
    expect(
      responseBody<PatientListResponse>(byHn).items.map(({ id }) => id),
    ).toContain(created[0].id);

    const thai = await createSignedPatient(
      browser,
      patientBody({
        patientHn: `TH-${randomUUID().slice(0, 8)}`,
        firstName: 'กมล',
        lastName: `ใจดี${lettersOnly(randomUUID().slice(0, 6))}`,
        dateOfBirth: '1984-05-07',
      }),
    );
    const byThai = await browser
      .get(`${API}/patients`)
      .query({ search: 'กมล' })
      .expect(200);
    expect(
      responseBody<PatientListResponse>(byThai).items.map(({ id }) => id),
    ).toContain(thai.id);

    const seen = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await browser
        .get(`${API}/patients`)
        .query({
          search: prefix,
          sort: 'name',
          limit: 1,
          ...(cursor ? { cursor } : {}),
        })
        .expect(200);
      const body = responseBody<PatientListResponse>(page);
      for (const row of body.items) {
        expect(seen.has(row.id)).toBe(false);
        seen.add(row.id);
      }
      cursor = body.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toEqual(new Set(created.map(({ id }) => id)));
  });

  it('shows hidden patients only for explicit showHidden query values (BR-06)', async () => {
    const browser = await browserFor(doctor);
    const patient = await createSignedPatient(browser);
    await browser.post(`${API}/patients/${patient.id}/hide`).expect(201);

    const defaultList = await browser
      .get(`${API}/patients?limit=50`)
      .expect(200);
    expect(
      responseBody<PatientListResponse>(defaultList).items.find(
        ({ id }) => id === patient.id,
      ),
    ).toBeUndefined();

    const shownList = await browser
      .get(`${API}/patients?showHidden=true&limit=50`)
      .expect(200);
    expect(
      responseBody<PatientListResponse>(shownList).items.find(
        ({ id }) => id === patient.id,
      ),
    ).toMatchObject({ id: patient.id, hidden: true });

    const falseList = await browser
      .get(`${API}/patients?showHidden=false&limit=50`)
      .expect(200);
    expect(
      responseBody<PatientListResponse>(falseList).items.find(
        ({ id }) => id === patient.id,
      ),
    ).toBeUndefined();

    const numericTrueList = await browser
      .get(`${API}/patients?showHidden=1&limit=50`)
      .expect(200);
    expect(
      responseBody<PatientListResponse>(numericTrueList).items.find(
        ({ id }) => id === patient.id,
      ),
    ).toMatchObject({ id: patient.id, hidden: true });

    const cursorPrefix = `Cursor-${lettersOnly(randomUUID().slice(0, 6))}`;
    const cursorPatients = await Promise.all(
      ['Alpha', 'Beta', 'Gamma'].map((lastName) =>
        createSignedPatient(
          browser,
          patientBody({
            patientHn: `${cursorPrefix}-${lastName}`,
            firstName: 'Cursor',
            lastName,
          }),
        ),
      ),
    );
    await browser
      .post(`${API}/patients/${cursorPatients[0].id}/hide`)
      .expect(201);
    const pagedIds: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await browser
        .get(`${API}/patients`)
        .query({
          search: cursorPrefix,
          sort: 'name',
          limit: 1,
          ...(cursor ? { cursor } : {}),
        })
        .expect(200);
      const body = responseBody<PatientListResponse>(page);
      pagedIds.push(...body.items.map(({ id }) => id));
      cursor = body.nextCursor ?? undefined;
    } while (cursor);
    expect(pagedIds).toEqual(cursorPatients.slice(1).map(({ id }) => id));
  });

  it('isolates patient read, update and list by the active hospital (BR-02)', async () => {
    const browserA = await browserFor(doctor);
    const browserB = await browserFor(multi, 'app', hospitalB.id);
    const patientB = await createSignedPatient(
      browserB,
      patientBody({ patientHn: `B-${randomUUID().slice(0, 8)}` }),
    );
    await browserA.get(`${API}/patients/${patientB.id}`).expect(404);
    await browserA
      .patch(`${API}/patients/${patientB.id}`)
      .send({
        expectedUpdatedAt: new Date().toISOString(),
        firstName: 'Intruder',
      })
      .expect(404);
    await browserA.delete(`${API}/patients/${patientB.id}`).expect(403);
    await browserA
      .get(`${API}/patients`)
      .query({ hospitalId: hospitalB.id })
      .expect(400);
    const list = await browserA.get(`${API}/patients`).expect(200);
    expect(
      responseBody<PatientListResponse>(list).items.map(({ id }) => id),
    ).not.toContain(patientB.id);
  });

  it('writes VIEW audit rows and returns patient details without storage metadata', async () => {
    const browser = await browserFor(doctor);
    const patient = await createSignedPatient(browser);
    const response = await browser
      .get(`${API}/patients/${patient.id}`)
      .expect(200);
    expect(responseBody<Record<string, unknown>>(response)).toMatchObject({
      id: patient.id,
      logCount: 0,
      photoCount: 0,
      consentStatus: 'valid',
    });
    expect(
      JSON.stringify(responseBody<Record<string, unknown>>(response)),
    ).not.toMatch(
      /signatureFileKey|statementTextSha256|passwordHash|storageKey/i,
    );
    expect(
      await prisma.auditLog.count({
        where: {
          hospitalId: hospitalA.id,
          patientId: patient.id,
          action: AuditAction.VIEW,
        },
      }),
    ).toBe(1);
  });

  it('checks PATCH concurrency and records old/new values', async () => {
    const browser = await browserFor(doctor);
    const patient = await createSignedPatient(browser);
    const updated = await browser
      .patch(`${API}/patients/${patient.id}`)
      .send({
        expectedUpdatedAt: patient.updatedAt,
        firstName: 'Changed',
      })
      .expect(200);
    expect(responseBody<PatientResponse>(updated).firstName).toBe('Changed');
    const auditRow = await prisma.auditLog.findFirstOrThrow({
      where: {
        hospitalId: hospitalA.id,
        patientId: patient.id,
        action: AuditAction.UPDATED,
      },
      select: { changes: true },
    });
    expect(auditRow.changes).toMatchObject({
      firstName: { old: patient.firstName, new: 'Changed' },
    });

    const stale = await browser
      .patch(`${API}/patients/${patient.id}`)
      .send({ expectedUpdatedAt: patient.updatedAt, lastName: 'Stale' })
      .expect(409);
    expect(responseBody<Record<string, unknown>>(stale)).toMatchObject({
      code: 'STALE',
      current: { firstName: 'Changed' },
    });
  });

  function lettersOnly(value: string): string {
    return value.replace(/[0-9]/g, (digit) =>
      String.fromCharCode(71 + Number(digit)),
    );
  }

  it('allows only hospital admins to soft-delete and restore; withdrawn consent blocks capture', async () => {
    const doctorBrowser = await browserFor(doctor);
    const staffBrowser = await browserFor(staff);
    const adminBrowser = await browserFor(
      hospitalAdmin,
      'hospital-admin',
      hospitalA.id,
    );
    const patient = await createSignedPatient(doctorBrowser);

    await doctorBrowser
      .delete(`${API}/patients/${patient.id}`)
      .send({ reason: 'not authorized' })
      .expect(403);
    await staffBrowser
      .post(`${API}/patients/${patient.id}/restore`)
      .expect(403);

    await doctorBrowser
      .post(`${API}/patients/${patient.id}/consent/withdraw`)
      .send({ reason: 'Patient withdrew consent' })
      .expect(201);
    await expect(
      consent.assertValidConsent(patient.id, hospitalA.id),
    ).rejects.toThrow(ForbiddenException);
    const consentResponse = await doctorBrowser
      .get(`${API}/patients/${patient.id}/consent`)
      .expect(200);
    const consentBodyResponse = responseBody<{
      status: string;
      signatureUrl: string;
    }>(consentResponse);
    expect(consentBodyResponse.status).toBe('withdrawn');
    expect(consentBodyResponse.signatureUrl).toContain(
      'object-storage.test/presigned/',
    );
    expect(JSON.stringify(consentBodyResponse)).not.toContain(
      'signatureFileKey',
    );

    await adminBrowser
      .delete(`${API}/patients/${patient.id}`)
      .send({ reason: 'Admin soft delete' })
      .expect(200);
    await doctorBrowser.get(`${API}/patients/${patient.id}`).expect(404);
    await doctorBrowser.get(`${API}/patients`).then((response) => {
      expect(
        responseBody<PatientListResponse>(response).items.map(({ id }) => id),
      ).not.toContain(patient.id);
    });
    const restored = await adminBrowser
      .post(`${API}/patients/${patient.id}/restore`)
      .expect(201);
    expect(responseBody<PatientResponse>(restored)).toMatchObject({
      id: patient.id,
      patientHn: patient.patientHn,
      firstName: patient.firstName,
      lastName: patient.lastName,
    });
    await doctorBrowser.get(`${API}/patients/${patient.id}`).expect(200);
  });

  it('keeps admin-created consent pending until signed', async () => {
    const adminBrowser = await browserFor(
      hospitalAdmin,
      'hospital-admin',
      hospitalA.id,
    );
    const created = await adminBrowser
      .post(`${API}/patients`)
      .send(patientBody())
      .expect(201);
    const createdBody = responseBody<PatientResponse>(created);
    createdPatientIds.add(createdBody.id);
    expect(createdBody.consentStatus).toBe('pending');
    await expect(
      consent.assertValidConsent(createdBody.id, hospitalA.id),
    ).rejects.toThrow(ForbiddenException);
    const pending = await adminBrowser
      .get(`${API}/patients/${createdBody.id}/consent`)
      .expect(200);
    expect(responseBody<Record<string, unknown>>(pending)).toEqual({
      status: 'pending',
    });
  });

  it('returns 403 for system-admin access to all patient and consent resources', async () => {
    const browser = await browserFor(systemAdmin, 'system-admin');
    await browser.get(`${API}/consent/current`).expect(403);
    await browser.get(`${API}/patients`).expect(403);
    await browser.get(`${API}/patients/${randomUUID()}`).expect(403);
    await browser.post(`${API}/patients`).send(patientBody()).expect(403);
    await browser
      .patch(`${API}/patients/${randomUUID()}`)
      .send({ expectedUpdatedAt: new Date().toISOString(), firstName: 'No' })
      .expect(403);
    await browser.delete(`${API}/patients/${randomUUID()}`).expect(403);
    await browser.post(`${API}/patients/${randomUUID()}/restore`).expect(403);
  });

  it('returns CONSENT_NOT_PUBLISHED for hospitals without a published statement', async () => {
    const user = await prisma.user.create({
      data: {
        firstName: 'No Consent',
        lastName: 'Doctor',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
      select: { id: true },
    });
    noConsentDoctor = {
      id: user.id,
      email: `no-consent-${randomUUID()}@naillog.test`,
    };
    const emailAddress = await prisma.userEmailAddress.create({
      data: { userId: user.id, email: noConsentDoctor.email },
      select: { id: true },
    });
    const hospital = await prisma.hospital.create({
      data: {
        nameEn: `No Consent ${randomUUID()}`,
        address: 'Test address',
        phoneNumber: '+66000000000',
        createdBy: systemAdmin.id,
      },
      select: { id: true },
    });
    noConsentHospitalId = hospital.id;
    const membership = await prisma.hospitalMembership.create({
      data: {
        userId: user.id,
        hospitalId: hospital.id,
        emailAddressId: emailAddress.id,
        status: 'active',
      },
      select: { id: true },
    });
    noConsentMembershipId = membership.id;
    const role = await prisma.membershipRole.create({
      data: {
        membershipId: membership.id,
        role: 'doctor',
        grantedBy: systemAdmin.id,
      },
      select: { id: true },
    });
    noConsentRoleId = role.id;
    const browser = await browserFor(noConsentDoctor, 'app', hospital.id);
    const response = await browser
      .post(`${API}/patients`)
      .send({ ...patientBody(), consent: consentBody() })
      .expect(409);
    expect(responseBody<{ code: string }>(response).code).toBe(
      'CONSENT_NOT_PUBLISHED',
    );
    await browser.get(`${API}/consent/current`).expect(409);
  });
});
