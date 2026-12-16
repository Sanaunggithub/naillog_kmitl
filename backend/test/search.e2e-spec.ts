import bcrypt from 'bcrypt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { photoFixture } from './photo-fixture';

const API = '/api/v1';
const PASSWORD = 'SearchTest123';

type Browser = ReturnType<typeof request.agent>;

function body<T>(response: { body: unknown }): T {
  return response.body as T;
}

describe('Global search (FR-SRCH-01/02/03/04/05/06/07/08/09)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let grantorId: string;
  let hospitalAId: string;
  let hospitalBId: string;
  let actorId: string;
  let actorEmail: string;
  let secondActorId: string;
  let patientId: string;
  let diagnosisRecordId: string;
  let hiddenPatientId: string;
  let deletedPatientId: string;
  let otherCreatedPatientId: string;
  let crossHospitalPatientId: string;
  let logId: string;
  let otherLogId: string;
  let otherPatientLogId: string;
  let ownTagId: string;
  let privateTagId: string;
  let actorBrowser: Browser;
  let secondBrowser: Browser;

  const fixtureUserIds: string[] = [];
  const fixturePatientIds: string[] = [];
  const fixtureHospitalIds: string[] = [];

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    app.useBodyParser('json', { limit: '1mb' });
    app.useBodyParser('urlencoded', { extended: true, limit: '1mb' });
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
    prisma = app.get(PrismaService);

    const grantor = await prisma.userEmailAddress.findFirst({
      where: { email: 'sysadmin@naillog.test' },
      select: { userId: true },
    });
    if (!grantor) throw new Error('Seed TEST_DATABASE_URL before e2e tests');
    grantorId = grantor.userId;

    await cleanupStale();

    hospitalAId = (
      await prisma.hospital.create({
        data: {
          nameEn: 'Search E2E Hospital A',
          address: 'Search fixture A',
          phoneNumber: '+6600000001',
          createdBy: grantorId,
        },
        select: { id: true },
      })
    ).id;
    fixtureHospitalIds.push(hospitalAId);

    hospitalBId = (
      await prisma.hospital.create({
        data: {
          nameEn: 'Search E2E Hospital B',
          address: 'Search fixture B',
          phoneNumber: '+6600000002',
          createdBy: grantorId,
        },
        select: { id: true },
      })
    ).id;
    fixtureHospitalIds.push(hospitalBId);

    const actor = await createUser(
      'search-e2e-actor',
      'John',
      'Smith',
      hospitalAId,
    );
    actorId = actor.id;
    actorEmail = actor.email;
    const second = await createUser(
      'search-e2e-second',
      'Private',
      'TagUser',
      hospitalAId,
    );
    secondActorId = second.id;

    const otherActor = await createUser(
      'search-e2e-other',
      'Other',
      'Hospital',
      hospitalBId,
    );

    patientId = (
      await prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          patientHn: 'SRCH-100',
          firstName: 'John',
          lastName: 'Smith',
          nationality: 'TH',
          mobilePhone: '66-81-234-5678',
          email: 'literal100%_@example.test',
          dateOfBirth: new Date('1990-11-25T00:00:00.000Z'),
          createdBy: actorId,
          createdByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;
    fixturePatientIds.push(patientId);

    hiddenPatientId = (
      await prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          patientHn: 'SRCH-HIDDEN',
          firstName: 'Hidden',
          lastName: 'AsterPhrase',
          nationality: 'US',
          createdBy: actorId,
          createdByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;
    fixturePatientIds.push(hiddenPatientId);

    deletedPatientId = (
      await prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          patientHn: 'SRCH-DELETED',
          firstName: 'Deleted',
          lastName: 'SearchPatient',
          createdBy: actorId,
          createdByRole: 'doctor',
          deletedAt: new Date(),
          deletedBy: actorId,
          deletionReason: 'test cleanup fixture',
        },
        select: { id: true },
      })
    ).id;
    fixturePatientIds.push(deletedPatientId);

    await prisma.patient.create({
      data: {
        hospitalId: hospitalAId,
        patientHn: 'SRCH-THAI',
        firstName: 'สมชาย',
        lastName: 'ทดสอบ',
        nationality: 'TH',
        createdBy: actorId,
        createdByRole: 'doctor',
      },
    });

    crossHospitalPatientId = (
      await prisma.patient.create({
        data: {
          hospitalId: hospitalBId,
          patientHn: 'SRCH-OTHER',
          firstName: 'Cross',
          lastName: 'HospitalSecret',
          createdBy: otherActor.id,
          createdByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;
    fixturePatientIds.push(crossHospitalPatientId);

    otherCreatedPatientId = (
      await prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          patientHn: 'SRCH-SECOND-CREATOR',
          firstName: 'Second',
          lastName: 'Creator',
          createdBy: secondActorId,
          createdByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;
    fixturePatientIds.push(otherCreatedPatientId);

    diagnosisRecordId = (
      await prisma.patientDiagnosisHistory.create({
        data: {
          hospitalId: hospitalAId,
          patientId,
          diagnosisLabel: 'Fungal Nail Aster Diagnosis',
          createdBy: actorId,
          createdByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;

    await prisma.userHiddenPatient.create({
      data: {
        userId: actorId,
        hospitalId: hospitalAId,
        patientId: hiddenPatientId,
      },
    });

    const ownTag = await prisma.userTag.create({
      data: {
        userId: actorId,
        hospitalId: hospitalAId,
        tagName: 'OwnVioletTag',
        color: 'purple',
      },
      select: { id: true },
    });
    ownTagId = ownTag.id;
    await prisma.userTagAssignment.create({
      data: {
        tagId: ownTag.id,
        userId: actorId,
        hospitalId: hospitalAId,
        patientId,
      },
    });

    const privateTag = await prisma.userTag.create({
      data: {
        userId: secondActorId,
        hospitalId: hospitalAId,
        tagName: 'PrivateSecondTag',
        color: 'blue',
      },
      select: { id: true },
    });
    privateTagId = privateTag.id;
    await prisma.userTagAssignment.create({
      data: {
        tagId: privateTag.id,
        userId: secondActorId,
        hospitalId: hospitalAId,
        patientId,
      },
    });

    logId = (
      await prisma.photoLog.create({
        data: {
          hospitalId: hospitalAId,
          patientId,
          capturedAt: new Date('2026-03-10T18:30:00.000Z'),
          capturedBy: actorId,
          capturedByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;

    await prisma.photo.create({
      data: await photoFixture(prisma, {
        hospitalId: hospitalAId,
        patientId,
        photoLogId: logId,
        area: 'left_hand',
        digit: 1,
        mode: 'dermoscope',
        takenAt: new Date('2026-03-10T18:30:00.000Z'),
        source: 'camera',
        capturedBy: actorId,
        capturedByRole: 'doctor',
        originalFileKey: 'search-e2e/searchable-photo.jpg',
      }),
    });

    await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: logId,
        authorId: actorId,
        authorRole: 'doctor',
        currentText:
          'Aster exact phrase with 100% value and underscore_name in Thai text สมชาย.',
      },
    });

    await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: logId,
        authorId: secondActorId,
        authorRole: 'doctor',
        currentText: 'Second author note for noteAuthor filtering.',
      },
    });

    otherLogId = (
      await prisma.photoLog.create({
        data: {
          hospitalId: hospitalAId,
          patientId,
          capturedAt: new Date('2026-03-12T10:00:00.000Z'),
          capturedBy: secondActorId,
          capturedByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;
    await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: otherLogId,
        authorId: secondActorId,
        authorRole: 'doctor',
        currentText: 'Second capture note.',
      },
    });

    otherPatientLogId = (
      await prisma.photoLog.create({
        data: {
          hospitalId: hospitalAId,
          patientId: otherCreatedPatientId,
          capturedAt: new Date('2026-03-09T10:00:00.000Z'),
          capturedBy: actorId,
          capturedByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;
    await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: otherPatientLogId,
        authorId: secondActorId,
        authorRole: 'doctor',
        currentText: 'Second patient note for sort tests.',
      },
    });

    await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: logId,
        authorId: actorId,
        authorRole: 'doctor',
        currentText: 'DeletedOnlyNeedle text',
        deletedAt: new Date(),
      },
    });

    const deletedPatientLog = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalAId,
        patientId: deletedPatientId,
        capturedAt: new Date('2026-03-11T10:00:00.000Z'),
        capturedBy: actorId,
        capturedByRole: 'doctor',
      },
      select: { id: true },
    });
    await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: deletedPatientLog.id,
        authorId: actorId,
        authorRole: 'doctor',
        currentText: 'DeletedPatientNeedle',
      },
    });

    const deletedLog = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalAId,
        patientId,
        capturedAt: new Date('2026-03-12T10:00:00.000Z'),
        capturedBy: actorId,
        capturedByRole: 'doctor',
        deletedAt: new Date(),
      },
      select: { id: true },
    });
    await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: deletedLog.id,
        authorId: actorId,
        authorRole: 'doctor',
        currentText: 'DeletedLogNeedle',
      },
    });

    actorBrowser = await login(actorEmail, hospitalAId);
    secondBrowser = await login(second.email, hospitalAId);
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.note.deleteMany({
      where: { hospitalId: { in: fixtureHospitalIds } },
    });
    await prisma.photo.deleteMany({
      where: { hospitalId: { in: fixtureHospitalIds } },
    });
    await prisma.photoLog.deleteMany({
      where: { hospitalId: { in: fixtureHospitalIds } },
    });
    const diagnosisRecords = await prisma.patientDiagnosisHistory.findMany({
      where: { patientId: { in: fixturePatientIds } },
      select: { id: true },
    });
    if (diagnosisRecords.length) {
      await prisma.patientDiagnosisHistoryVersion.deleteMany({
        where: {
          diagnosisRecordId: { in: diagnosisRecords.map(({ id }) => id) },
        },
      });
    }
    await prisma.patientDiagnosisHistory.deleteMany({
      where: { patientId: { in: fixturePatientIds } },
    });
    await prisma.userHiddenPatient.deleteMany({
      where: {
        userId: { in: fixtureUserIds },
        hospitalId: { in: fixtureHospitalIds },
      },
    });
    await prisma.userTagAssignment.deleteMany({
      where: {
        userId: { in: fixtureUserIds },
        hospitalId: { in: fixtureHospitalIds },
      },
    });
    await prisma.userTag.deleteMany({
      where: {
        userId: { in: fixtureUserIds },
        hospitalId: { in: fixtureHospitalIds },
      },
    });
    await prisma.patient.deleteMany({
      where: { hospitalId: { in: fixtureHospitalIds } },
    });
    await prisma.consentStatementVersion.deleteMany({
      where: { hospitalId: { in: fixtureHospitalIds } },
    });
    await prisma.membershipRole.deleteMany({
      where: { membership: { hospitalId: { in: fixtureHospitalIds } } },
    });
    await prisma.userSession.deleteMany({
      where: { userId: { in: fixtureUserIds } },
    });
    await prisma.userHospitalPreference.deleteMany({
      where: {
        userId: { in: fixtureUserIds },
        hospitalId: { in: fixtureHospitalIds },
      },
    });
    await prisma.hospitalMembership.deleteMany({
      where: { hospitalId: { in: fixtureHospitalIds } },
    });
    await prisma.loginAttempt.deleteMany({
      where: { userId: { in: fixtureUserIds } },
    });
    await prisma.userEmailAddress.deleteMany({
      where: { userId: { in: fixtureUserIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: fixtureUserIds } } });
    await prisma.hospital.deleteMany({
      where: { id: { in: fixtureHospitalIds } },
    });
    await app?.close();
  });

  async function createUser(
    prefix: string,
    firstName: string,
    lastName: string,
    hospitalId: string,
  ) {
    const email = `${prefix}@naillog.test`;
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    const user = await prisma.user.create({
      data: { passwordHash, firstName, lastName, timeZone: 'Asia/Bangkok' },
      select: { id: true },
    });
    fixtureUserIds.push(user.id);
    const emailAddress = await prisma.userEmailAddress.create({
      data: { userId: user.id, email, verifiedAt: new Date() },
      select: { id: true },
    });
    const membership = await prisma.hospitalMembership.create({
      data: { userId: user.id, hospitalId, emailAddressId: emailAddress.id },
      select: { id: true },
    });
    await prisma.membershipRole.create({
      data: {
        membershipId: membership.id,
        role: 'doctor',
        grantedBy: grantorId,
      },
    });
    return { id: user.id, email };
  }

  async function login(email: string, hospitalId: string): Promise<Browser> {
    const browser = request.agent(app.getHttpServer());
    const response = await browser
      .post(`${API}/auth/app/login`)
      .send({ identifier: email, password: PASSWORD })
      .expect(200);
    const loginBody = body<{
      loginTicket?: string;
      requiresHospitalChoice?: boolean;
    }>(response);
    if (loginBody.requiresHospitalChoice) {
      await browser
        .post(`${API}/auth/select-hospital`)
        .send({ loginTicket: loginBody.loginTicket, hospitalId })
        .expect(200);
    }
    return browser;
  }

  async function cleanupStale() {
    const staleUsers = await prisma.user.findMany({
      where: {
        emails: { some: { email: { startsWith: 'search-e2e-' } } },
      },
      select: { id: true },
    });
    const ids = staleUsers.map((user) => user.id);
    if (!ids.length) return;
    const staleHospitals = await prisma.hospital.findMany({
      where: {
        nameEn: { in: ['Search E2E Hospital A', 'Search E2E Hospital B'] },
      },
      select: { id: true },
    });
    const hospitalIds = staleHospitals.map((hospital) => hospital.id);
    if (hospitalIds.length) {
      await prisma.note.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.photo.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.photoLog.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.userHiddenPatient.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.userTagAssignment.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.userTag.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      const diagnosisRecords = await prisma.patientDiagnosisHistory.findMany({
        where: { hospitalId: { in: hospitalIds } },
        select: { id: true },
      });
      if (diagnosisRecords.length) {
        await prisma.patientDiagnosisHistoryVersion.deleteMany({
          where: {
            diagnosisRecordId: { in: diagnosisRecords.map(({ id }) => id) },
          },
        });
      }
      await prisma.patientDiagnosisHistory.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.patient.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.consentStatementVersion.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.membershipRole.deleteMany({
        where: { membership: { hospitalId: { in: hospitalIds } } },
      });
      await prisma.userSession.deleteMany({
        where: { userId: { in: ids } },
      });
      await prisma.userHospitalPreference.deleteMany({
        where: { userId: { in: ids }, hospitalId: { in: hospitalIds } },
      });
      await prisma.hospitalMembership.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.hospital.deleteMany({ where: { id: { in: hospitalIds } } });
    }
    await prisma.loginAttempt.deleteMany({
      where: { userId: { in: ids } },
    });
    await prisma.userEmailAddress.deleteMany({
      where: { userId: { in: ids } },
    });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }

  it('matches case, spacing, part-of-word, Thai and AND tokens', async () => {
    const caseResult = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'john smith' })
      .expect(200);
    expect(
      body<{ patients: Array<{ patient: { hn: string } }> }>(
        caseResult,
      ).patients.some((item) => item.patient.hn === 'SRCH-100'),
    ).toBe(true);

    const compact = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'johnsmith' })
      .expect(200);
    expect(
      body<{ patients: unknown[] }>(compact).patients.length,
    ).toBeGreaterThan(0);

    const thai = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'สมชาย' })
      .expect(200);
    expect(body<{ patients: unknown[] }>(thai).patients.length).toBeGreaterThan(
      0,
    );

    const andResult = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'john fungal' })
      .expect(200);
    expect(
      body<{ patients: Array<{ patient: { hn: string } }> }>(
        andResult,
      ).patients.some((item) => item.patient.hn === 'SRCH-100'),
    ).toBe(true);
  });

  it('searches using the effective edited diagnosis label', async () => {
    await actorBrowser
      .patch(`${API}/patients/${patientId}/diagnoses/${diagnosisRecordId}`)
      .send({
        label: 'Fungal Nail UpdatedDiagnosisNeedle',
        expectedVersion: 1,
      })
      .expect(200);
    const response = await actorBrowser
      .get(`${API}/search`)
      .query({ q: 'UpdatedDiagnosisNeedle', type: 'patients' })
      .expect(200);
    expect(
      body<{ items: Array<{ patientId: string }> }>(response).items.some(
        ({ patientId: resultPatientId }) => resultPatientId === patientId,
      ),
    ).toBe(true);
  });

  it('normalizes phones and supports quoted phrases and literal percent/underscore', async () => {
    for (const q of ['66-81-234-5678', '0812345678', '(66) 81 234 5678']) {
      const response = await actorBrowser
        .get(`${API}/search/quick`)
        .query({ q })
        .expect(200);
      expect(
        body<{ patients: Array<{ patient: { hn: string } }> }>(
          response,
        ).patients.some((item) => item.patient.hn === 'SRCH-100'),
      ).toBe(true);
    }

    const phrase = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: '"exact phrase"' })
      .expect(200);
    expect(body<{ notes: unknown[] }>(phrase).notes.length).toBeGreaterThan(0);

    const percent = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: '100%' })
      .expect(200);
    expect(body<{ notes: unknown[] }>(percent).notes.length).toBeGreaterThan(0);

    const literalUnderscore = await actorBrowser
      .get(`${API}/search`)
      .query({ q: 'underscore_', type: 'notes' })
      .expect(200);
    expect(
      body<{ items: unknown[] }>(literalUnderscore).items.length,
    ).toBeGreaterThan(0);

    const underscore = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: '_' })
      .expect(200);
    expect(
      body<{ patients: Array<{ patient: { hn: string } }> }>(
        underscore,
      ).patients.some((item) => item.patient.hn === 'SRCH-100'),
    ).toBe(true);
  });

  it('marks hidden patients and excludes them when requested', async () => {
    const all = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'AsterPhrase' })
      .expect(200);
    const patient = body<{
      patients: Array<{ patient: { hn: string }; hidden: boolean }>;
    }>(all).patients.find((item) => item.patient.hn === 'SRCH-HIDDEN');
    expect(patient?.hidden).toBe(true);

    const excluded = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'AsterPhrase', excludeHidden: 'true' })
      .expect(200);
    expect(
      body<{ patients: Array<{ patient: { hn: string } }> }>(
        excluded,
      ).patients.some((item) => item.patient.hn === 'SRCH-HIDDEN'),
    ).toBe(false);

    await secondBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'AsterPhrase' })
      .expect(200);
  });

  it('isolates hospitals and excludes deleted patients, logs and notes', async () => {
    const quick = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'HospitalSecret' })
      .expect(200);
    expect(body<{ patients: unknown[] }>(quick).patients).toEqual([]);

    const deleted = await actorBrowser
      .get(`${API}/search/quick`)
      .query({
        q: 'DeletedPatientNeedle DeletedLogNeedle DeletedOnlyNeedle SearchPatient',
      })
      .expect(200);
    const deletedBody = body<{
      patients: unknown[];
      photoLogs: unknown[];
      notes: unknown[];
    }>(deleted);
    expect(deletedBody.patients).toEqual([]);
    expect(deletedBody.photoLogs).toEqual([]);
    expect(deletedBody.notes).toEqual([]);
  });

  it('uses only the current user tags', async () => {
    const own = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'OwnVioletTag' })
      .expect(200);
    expect(body<{ patients: unknown[] }>(own).patients.length).toBeGreaterThan(
      0,
    );

    const privateTag = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'PrivateSecondTag' })
      .expect(200);
    expect(body<{ patients: unknown[] }>(privateTag).patients.length).toBe(0);
  });

  it('applies log dates, photo position, imaging mode, and actor filters', async () => {
    const run = async (filters: Record<string, string>) => {
      const response = await actorBrowser
        .get(`${API}/search`)
        .query({ q: '', type: 'logs', ...filters })
        .expect(200);
      return body<{ items: Array<{ logId: string }> }>(response).items;
    };

    expect(
      (await run({ from: '2026-03-11', to: '2026-03-11' })).map(
        (item) => item.logId,
      ),
    ).toContain(logId);
    expect(
      (await run({ from: '2026-03-11', to: '2026-03-11' })).map(
        (item) => item.logId,
      ),
    ).not.toContain(otherLogId);
    expect(
      (await run({ area: 'left_hand' })).map((item) => item.logId),
    ).toContain(logId);
    expect(
      (await run({ area: 'right_hand' })).map((item) => item.logId),
    ).not.toContain(logId);
    expect((await run({ digit: '1' })).map((item) => item.logId)).toContain(
      logId,
    );
    expect((await run({ digit: '2' })).map((item) => item.logId)).not.toContain(
      logId,
    );
    expect(
      (await run({ mode: 'dermoscope' })).map((item) => item.logId),
    ).toContain(logId);
    expect(
      (await run({ mode: 'clinical' })).map((item) => item.logId),
    ).not.toContain(logId);
    expect(
      (await run({ capturedBy: actorId })).map((item) => item.logId),
    ).toContain(logId);
    expect(
      (await run({ capturedBy: actorId })).map((item) => item.logId),
    ).not.toContain(otherLogId);

    for (const q of ['left_hand', '1', 'dermoscope']) {
      const searchablePhoto = await actorBrowser
        .get(`${API}/search`)
        .query({ q, type: 'logs' })
        .expect(200);
      expect(
        body<{ items: Array<{ logId: string }> }>(searchablePhoto).items.some(
          (item) => item.logId === logId,
        ),
      ).toBe(true);
    }
  });

  it('filters note authors, personal tags, creator, and consent state', async () => {
    const notesByActor = await actorBrowser
      .get(`${API}/search`)
      .query({ q: '', type: 'notes', noteAuthor: actorId })
      .expect(200);
    const actorNoteItems = body<{
      items: Array<{ patientId: string; noteId: string }>;
    }>(notesByActor).items;
    expect(actorNoteItems.length).toBeGreaterThan(0);
    expect(
      actorNoteItems.every((item) => item.patientId !== otherCreatedPatientId),
    ).toBe(true);

    const ownTag = await actorBrowser
      .get(`${API}/search`)
      .query({ q: '', type: 'patients', tagIds: ownTagId })
      .expect(200);
    const ownTagIds = body<{ items: Array<{ patientId: string }> }>(
      ownTag,
    ).items.map((item) => item.patientId);
    expect(ownTagIds).toContain(patientId);
    expect(ownTagIds).not.toContain(otherCreatedPatientId);

    const privateTag = await actorBrowser
      .get(`${API}/search`)
      .query({ q: '', type: 'patients', tagIds: privateTagId })
      .expect(200);
    expect(body<{ items: unknown[] }>(privateTag).items).toEqual([]);

    const addedByMe = await actorBrowser
      .get(`${API}/search`)
      .query({ q: '', type: 'patients', addedByMe: 'true' })
      .expect(200);
    const createdIds = body<{ items: Array<{ patientId: string }> }>(
      addedByMe,
    ).items.map((item) => item.patientId);
    expect(createdIds).toContain(patientId);
    expect(createdIds).not.toContain(otherCreatedPatientId);

    const excludeHidden = await actorBrowser
      .get(`${API}/search`)
      .query({ q: '', type: 'patients', excludeHidden: 'true' })
      .expect(200);
    expect(
      body<{ items: Array<{ patientId: string }> }>(excludeHidden).items.some(
        (item) => item.patientId === hiddenPatientId,
      ),
    ).toBe(false);

    const pending = await actorBrowser
      .get(`${API}/search`)
      .query({ q: '', type: 'patients', consentStatus: 'pending' })
      .expect(200);
    expect(
      body<{ items: Array<{ patientId: string }> }>(pending).items.some(
        (item) => item.patientId === hiddenPatientId,
      ),
    ).toBe(true);

    for (const status of ['valid', 'withdrawn', 'superseded']) {
      const result = await actorBrowser
        .get(`${API}/search`)
        .query({ q: '', type: 'patients', consentStatus: status })
        .expect(200);
      expect(body<{ items: unknown[] }>(result).items).toEqual([]);
    }
  });

  it('matches date tokens in local time, supported formats, and Buddhist Era', async () => {
    for (const q of ['2026-03-11', '11/03/2026', '11 Mar 2026', '11/03/2569']) {
      const response = await actorBrowser
        .get(`${API}/search`)
        .query({ q, type: 'logs' })
        .expect(200);
      expect(
        body<{ items: Array<{ logId: string }> }>(response).items.some(
          (item) => item.logId === logId,
        ),
      ).toBe(true);
    }

    const dob = await actorBrowser
      .get(`${API}/search`)
      .query({ q: '25 Nov 1990', type: 'patients' })
      .expect(200);
    expect(
      body<{ items: Array<{ patientId: string }> }>(dob).items.some(
        (item) => item.patientId === patientId,
      ),
    ).toBe(true);
  });

  it('sorts by relevance, date, and patient name', async () => {
    const relevance = await actorBrowser
      .get(`${API}/search`)
      .query({ q: 'SRCH-100', type: 'patients', sort: 'relevance' })
      .expect(200);
    expect(
      body<{ items: Array<{ patientId: string }> }>(relevance).items[0]
        .patientId,
    ).toBe(patientId);

    const byName = await actorBrowser
      .get(`${API}/search`)
      .query({ q: 'SRCH', type: 'patients', sort: 'name' })
      .expect(200);
    const names = body<{ items: Array<{ patient: { name: string } }> }>(
      byName,
    ).items.map((item) => item.patient.name.toLowerCase());
    expect(names.indexOf('john smith')).toBeLessThan(
      names.indexOf('second creator'),
    );

    const logsByDate = await actorBrowser
      .get(`${API}/search`)
      .query({ q: 'John', type: 'logs', sort: 'date' })
      .expect(200);
    expect(
      body<{ items: Array<{ logId: string }> }>(logsByDate).items[0].logId,
    ).toBe(otherLogId);

    const notesByName = await actorBrowser
      .get(`${API}/search`)
      .query({ q: '', type: 'notes', noteAuthor: secondActorId, sort: 'name' })
      .expect(200);
    const sortedNotes = body<{ items: Array<{ patientId: string }> }>(
      notesByName,
    ).items;
    expect(sortedNotes[sortedNotes.length - 1].patientId).toBe(
      otherCreatedPatientId,
    );
  });

  it('searches only an active patient in the current hospital', async () => {
    const response = await actorBrowser
      .get(`${API}/patients/${patientId}/search`)
      .query({ q: 'John' })
      .expect(200);
    const results = body<{
      photoLogs: Array<{ patientId: string }>;
      notes: Array<{ patientId: string }>;
    }>(response);
    expect(results.photoLogs.length).toBeGreaterThan(0);
    expect(results.notes.length).toBeGreaterThan(0);
    expect(
      [...results.photoLogs, ...results.notes].every(
        (item) => item.patientId === patientId,
      ),
    ).toBe(true);

    await actorBrowser
      .get(`${API}/patients/${crossHospitalPatientId}/search`)
      .query({ q: 'HospitalSecret' })
      .expect(404);
    await actorBrowser
      .get(`${API}/patients/${deletedPatientId}/search`)
      .query({ q: 'DeletedPatientNeedle' })
      .expect(404);
  });

  it('returns no system-admin access and no storage keys', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/system-admin/login`)
      .send({ identifier: 'sysadmin@naillog.test', password: 'Password123' })
      .expect(200);
    await agent.get(`${API}/search/quick`).query({ q: 'John' }).expect(403);

    const response = await actorBrowser
      .get(`${API}/search/quick`)
      .query({ q: 'John' })
      .expect(200);
    expect(JSON.stringify(response.body)).not.toContain('originalFileKey');
    expect(JSON.stringify(response.body)).not.toContain('thumbnailFileKey');
    expect(JSON.stringify(response.body)).not.toContain('signatureFileKey');
  });

  it('paginates patients with a stable cursor', async () => {
    for (let index = 0; index < 25; index += 1) {
      await prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          patientHn: `PAGE-${index}`,
          firstName: 'PageToken',
          lastName: `Unique-${index}`,
          createdBy: actorId,
          createdByRole: 'doctor',
        },
      });
    }

    const firstResponse = await actorBrowser
      .get(`${API}/search`)
      .query({ q: 'PageToken', type: 'patients', limit: '20' })
      .expect(200);
    const first = body<{ items: unknown[]; nextCursor: string | null }>(
      firstResponse,
    );
    expect(first.items).toHaveLength(20);
    expect(first.nextCursor).toBeTruthy();

    const secondResponse = await actorBrowser
      .get(`${API}/search`)
      .query({
        q: 'PageToken',
        type: 'patients',
        limit: '20',
        cursor: first.nextCursor,
      })
      .expect(200);
    const second = body<{ items: unknown[]; nextCursor: string | null }>(
      secondResponse,
    );
    expect(second.items.length).toBeGreaterThan(0);

    const repeated = await actorBrowser
      .get(`${API}/search`)
      .query({ q: 'PageToken', type: 'patients', limit: '20' })
      .expect(200);
    expect(body<{ items: unknown[] }>(repeated).items).toEqual(first.items);
  });
});
