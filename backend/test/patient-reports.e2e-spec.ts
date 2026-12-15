import { VersioningType, ValidationPipe } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import pdfParse from 'pdf-parse';
import sharp from 'sharp';
import yauzl from 'yauzl';
import { AuditService } from '../src/audit/audit.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';
import { photoFixture } from './photo-fixture';

const API = '/api/v1';
const PASSWORD = 'PatientReportsE2e123';
type Browser = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type TestPatient = {
  id: string;
  patientHn: string;
  firstName: string;
  lastName: string;
};
type PdfResponse = {
  body: unknown;
  headers: Record<string, string>;
  status: number;
};
type ExtractedPageData = {
  getTextContent(): Promise<{ items: Array<{ str?: string }> }>;
};

function body<T>(response: { body: unknown }): T {
  return response.body as T;
}

function pdfRequest(browser: Browser, route: string) {
  return browser
    .get(route)
    .buffer(true)
    .parse((response, callback) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      response.once('end', () => callback(null, Buffer.concat(chunks)));
    });
}

function pdfBuffer(response: PdfResponse): Buffer {
  if (Buffer.isBuffer(response.body)) return response.body;
  throw new Error('Expected the PDF response body to be a Buffer');
}

async function extractPages(buffer: Buffer): Promise<string[]> {
  const pages: string[] = [];
  await pdfParse(buffer, {
    pagerender: async (pageData: ExtractedPageData) => {
      const content = await pageData.getTextContent();
      const text = content.items.map(({ str }) => str ?? '').join('');
      pages.push(text);
      return text;
    },
  });
  return pages;
}

async function extractZipEntries(buffer: Buffer): Promise<Map<string, Buffer>> {
  const zipFile = await yauzl.fromBufferPromise(buffer, { lazyEntries: true });
  const entries = new Map<string, Buffer>();
  try {
    for await (const entry of zipFile.eachEntry()) {
      const stream = await zipFile.openReadStreamPromise(entry);
      const chunks: Uint8Array[] = [];
      for await (const chunk of stream as AsyncIterable<Uint8Array>) {
        chunks.push(Uint8Array.from(chunk));
      }
      entries.set(entry.fileName, Buffer.concat(chunks));
    }
  } finally {
    zipFile.close();
  }
  return entries;
}

describe('Patient PDF reports (FR-PRT-02/FR-CON-11/BR-02/06/07/09)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let audit: AuditService;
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
  let reportPatient: TestPatient;
  let otherHospitalPatient: TestPatient;
  let deletedPatientId: string;
  let uploadActivityPatientId: string;
  let consentText: string;
  let newerStatementText: string;
  let profilePhotoKey: string;
  let privateTagName: string;
  let png: Buffer;
  const users: TestUser[] = [];
  const patientIds: string[] = [];
  const logIds: string[] = [];
  const photoIds: string[] = [];
  const noteIds: string[] = [];
  const profilePhotoIds: string[] = [];
  const storage = new InMemoryStorageFake();
  const originalReportEnvironment: Record<string, string | undefined> = {};

  beforeAll(async () => {
    for (const [name, value] of Object.entries({
      REPORT_MAX_BYTES: '52428800',
      REPORT_MAX_CONCURRENCY: '2',
      REPORT_IMAGE_MAX_PX: '1600',
      REPORT_MAX_PHOTOS: '40',
      REPORT_ZIP_MAX_FILES: '4',
      REPORT_ZIP_MAX_BYTES: '1024',
    })) {
      originalReportEnvironment[name] = process.env[name];
      process.env[name] = value;
    }

    png = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: { r: 120, g: 80, b: 200 },
      },
    })
      .png()
      .toBuffer();

    const { AppModule } =
      jest.requireActual<typeof import('../src/app.module')>(
        '../src/app.module',
      );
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

    const unique = randomUUID()
      .replaceAll('-', '')
      .replace(/[0-9]/g, 'a')
      .slice(0, 10);
    consentText = `ข้าพเจ้ายินยอมให้โรงพยาบาลบันทึกภาพเล็บเพื่อการรักษา ${unique} ${'ข้อความความยินยอมฉบับเก่าที่จัดเก็บไว้ '.repeat(75)}`;
    await publishConsent({
      th: consentText,
      en: `Signed English statement ${unique}`,
    });
    newerStatementText = `ข้อความความยินยอมฉบับใหม่ ${unique}`;

    const patientName = `พิมพ์ใจ${unique}`;
    const patientLastName = `สุขดี${unique}`;
    const patientResponse = await doctorA.post(`${API}/patients`).send({
      patientHn: `RP-${randomUUID().slice(0, 12)}`,
      firstName: patientName,
      lastName: patientLastName,
      gender: 'female',
      dateOfBirth: '1990-01-02',
      nationality: 'TH',
      mobilePhone: '+66123456789',
      email: `patient-${unique}@naillog.test`,
      consent: {
        language: 'th',
        signatureImage: png.toString('base64'),
        signerName: `${patientName} ${patientLastName}`,
        signerRole: 'legal_representative',
        relationship: 'parent',
      },
    });
    if (patientResponse.status !== 201) {
      throw new Error(
        `Patient setup failed (${patientResponse.status}): ${JSON.stringify(patientResponse.body)}`,
      );
    }
    reportPatient = body<TestPatient>(patientResponse);
    patientIds.push(reportPatient.id);
    const consent = await prisma.patientConsent.findFirstOrThrow({
      where: { hospitalId: hospitalAId, patientId: reportPatient.id },
      select: { signatureFileKey: true },
    });
    if (!consent.signatureFileKey) {
      throw new Error('Report fixture consent is missing its signature key');
    }
    await storage.putObject(consent.signatureFileKey, png);

    await publishConsent({
      th: newerStatementText,
      en: `New English statement ${unique}`,
    });
    await prisma.userHospitalPreference.upsert({
      where: {
        userId_hospitalId: { userId: doctor.id, hospitalId: hospitalAId },
      },
      create: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        language: 'th',
      },
      update: { language: 'th' },
    });
    await createSummaryFixtures();

    otherHospitalPatient = await prisma.patient.create({
      data: {
        hospitalId: hospitalBId,
        patientHn: `RP-${randomUUID().slice(0, 12)}`,
        firstName: `รายงาน${unique}`,
        lastName: `ข้ามโรงพยาบาล${unique}`,
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
      select: {
        id: true,
        patientHn: true,
        firstName: true,
        lastName: true,
      },
    });
    patientIds.push(otherHospitalPatient.id);

    const deletedPatient = await prisma.patient.create({
      data: {
        hospitalId: hospitalAId,
        patientHn: `RP-${randomUUID().slice(0, 12)}`,
        firstName: `ลบแล้ว${unique}`,
        lastName: `รายงาน${unique}`,
        status: 'deleted',
        deletedAt: new Date(),
        deletedBy: hospitalAdmin.id,
        deletionReason: 'PDF report fixture',
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
      select: { id: true },
    });
    deletedPatientId = deletedPatient.id;
    patientIds.push(deletedPatientId);
  });

  afterAll(async () => {
    if (prisma && users.length) {
      const userIds = users.map(({ id }) => id);
      if (patientIds.length) {
        const diagnosisRecords = await prisma.patientDiagnosisHistory.findMany({
          where: { patientId: { in: patientIds } },
          select: { id: true },
        });
        if (diagnosisRecords.length) {
          await prisma.patientDiagnosisHistoryVersion.deleteMany({
            where: {
              diagnosisRecordId: {
                in: diagnosisRecords.map(({ id }) => id),
              },
            },
          });
        }
      }
      if (patientIds.length) {
        await prisma.patient.updateMany({
          where: { id: { in: patientIds }, status: 'active' },
          data: {
            status: 'deleted',
            deletedAt: new Date(),
            deletedBy: hospitalAdmin.id,
            deletionReason: 'PDF report E2E cleanup',
          },
        });
      }
      if (logIds.length) {
        await prisma.photoLog.updateMany({
          where: { id: { in: logIds }, deletedAt: null },
          data: {
            status: 'deleted',
            deletedAt: new Date(),
            deletedBy: hospitalAdmin.id,
            deletionReason: 'PDF report E2E cleanup',
          },
        });
      }
      if (noteIds.length) {
        await prisma.note.updateMany({
          where: { id: { in: noteIds }, deletedAt: null },
          data: { status: 'deleted', deletedAt: new Date() },
        });
      }
      if (photoIds.length) {
        await prisma.photo.updateMany({
          where: { id: { in: photoIds }, deletedAt: null },
          data: {
            status: 'deleted',
            deletedAt: new Date(),
            deletedBy: hospitalAdmin.id,
            deletionReason: 'PDF report E2E cleanup',
          },
        });
      }
      if (profilePhotoIds.length) {
        await prisma.patientPhoto.updateMany({
          where: { id: { in: profilePhotoIds }, deletedAt: null },
          data: {
            isCurrent: false,
            deletedAt: new Date(),
            deletedBy: hospitalAdmin.id,
          },
        });
      }
      await prisma.userHiddenPatient.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userTagAssignment.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userTag.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.loginAttempt.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.systemAdminGrant.deleteMany({
        where: { userId: systemAdmin.id },
      });
      await prisma.userHospitalPreference.deleteMany({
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
    for (const [name, value] of Object.entries(originalReportEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  async function createUser(
    label: string,
    roles: Array<{ hospitalId: string; role: string }>,
  ): Promise<TestUser> {
    const unique = randomUUID();
    const email = `patient-report-${label}-${unique}@naillog.test`;
    const user = await prisma.user.create({
      data: {
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        firstName: `Report${label}${unique.slice(0, 6)}`,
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

  async function publishConsent(translations: {
    en: string;
    th: string;
  }): Promise<void> {
    const draftResponse = await hospitalAdminBrowser
      .post(`${API}/hospital-admin/consent/versions`)
      .send({})
      .expect(201);
    const draft = body<{ id: string }>(draftResponse);
    await hospitalAdminBrowser
      .patch(`${API}/hospital-admin/consent/versions/${draft.id}`)
      .send(translations)
      .expect(200);
    await hospitalAdminBrowser
      .post(`${API}/hospital-admin/consent/versions/${draft.id}/publish`)
      .send({ effectiveAt: new Date().toISOString() })
      .expect(201);
  }

  async function createSummaryFixtures(): Promise<void> {
    const id = randomUUID();
    profilePhotoKey = `report-fixture/profile-${id}.png`;
    await storage.putObject(profilePhotoKey, png);
    const profilePhoto = await prisma.patientPhoto.create({
      data: {
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        fileKey: profilePhotoKey,
        contentType: 'image/png',
        fileSizeBytes: BigInt(png.length),
        widthPixels: 2,
        heightPixels: 2,
        isCurrent: true,
        uploadedBy: doctor.id,
      },
      select: { id: true },
    });
    profilePhotoIds.push(profilePhoto.id);

    await prisma.patientDiagnosisHistory.create({
      data: {
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        diagnosisLabel: 'Onychomycosis',
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
    });
    privateTagName = `private-${randomUUID().slice(0, 8)}`;
    const tag = await prisma.userTag.create({
      data: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        tagName: privateTagName,
        color: 'blue',
      },
      select: { id: true },
    });
    await prisma.userTagAssignment.create({
      data: {
        tagId: tag.id,
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
      },
    });
    await prisma.userHiddenPatient.create({
      data: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
      },
    });

    for (let index = 0; index < 12; index += 1) {
      const log = await prisma.photoLog.create({
        data: {
          hospitalId: hospitalAId,
          patientId: reportPatient.id,
          capturedAt: new Date(Date.now() - index * 60_000),
          capturedBy: doctor.id,
          capturedByRole: 'doctor',
        },
        select: { id: true, capturedAt: true },
      });
      logIds.push(log.id);
      const photo = await prisma.photo.create({
        data: await photoFixture(prisma, {
          hospitalId: hospitalAId,
          patientId: reportPatient.id,
          photoLogId: log.id,
          area: 'left_hand',
          digit: 1,
          mode: index % 2 === 0 ? 'clinical' : 'dermoscope',
          takenAt: log.capturedAt,
          source: 'camera',
          capturedBy: doctor.id,
          capturedByRole: 'doctor',
          originalFileKey: `report-fixture/photo-${id}-${index}.png`,
          contentType: 'image/png',
        }),
        select: { id: true },
      });
      photoIds.push(photo.id);
      await storage.putObject(`report-fixture/photo-${id}-${index}.png`, png);

      if (index === 0) {
        const deletedPhoto = await prisma.photo.create({
          data: await photoFixture(prisma, {
            hospitalId: hospitalAId,
            patientId: reportPatient.id,
            photoLogId: log.id,
            area: 'right_foot',
            digit: 2,
            mode: 'clinical',
            takenAt: log.capturedAt,
            source: 'camera',
            capturedBy: doctor.id,
            capturedByRole: 'doctor',
            originalFileKey: `report-fixture/deleted-photo-${id}.png`,
            status: 'deleted',
            deletedAt: new Date(),
            deletedBy: doctor.id,
            deletionReason: 'report fixture',
          }),
          select: { id: true },
        });
        photoIds.push(deletedPhoto.id);
      }
    }

    const deletedLog = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        capturedAt: new Date(Date.now() - 13 * 60_000),
        capturedBy: doctor.id,
        capturedByRole: 'doctor',
        status: 'deleted',
        deletedAt: new Date(),
        deletedBy: doctor.id,
        deletionReason: 'report fixture',
      },
      select: { id: true, capturedAt: true },
    });
    logIds.push(deletedLog.id);
    const deletedLogPhoto = await prisma.photo.create({
      data: await photoFixture(prisma, {
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        photoLogId: deletedLog.id,
        area: 'right_foot',
        digit: 3,
        mode: 'clinical',
        takenAt: deletedLog.capturedAt,
        source: 'camera',
        capturedBy: doctor.id,
        capturedByRole: 'doctor',
        originalFileKey: `report-fixture/deleted-log-photo-${id}.png`,
      }),
      select: { id: true },
    });
    photoIds.push(deletedLogPhoto.id);
  }

  it('counts only this user and hospital uploads within the Bangkok day', async () => {
    const activityPatient = await prisma.patient.create({
      data: {
        hospitalId: hospitalAId,
        patientHn: `UA-${randomUUID().slice(0, 12)}`,
        firstName: `Upload${randomUUID().slice(0, 8)}`,
        lastName: `Activity${randomUUID().slice(0, 8)}`,
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
      select: { id: true },
    });
    patientIds.push(activityPatient.id);
    uploadActivityPatientId = activityPatient.id;
    const localDateParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      localDateParts.find((item) => item.type === type)?.value ?? '';
    const localDate = `${part('year')}-${part('month')}-${part('day')}`;
    const startUtc = new Date(
      Date.UTC(
        Number(part('year')),
        Number(part('month')) - 1,
        Number(part('day')),
        -7,
      ),
    );
    const at = (createdAt: Date, patientId = activityPatient.id) =>
      prisma.photoLog.create({
        data: {
          hospitalId:
            patientId === otherHospitalPatient.id ? hospitalBId : hospitalAId,
          patientId,
          capturedAt: createdAt,
          capturedBy: doctor.id,
          capturedByRole: 'doctor',
        },
        select: { id: true },
      });
    const createPhoto = async ({
      userId,
      hospitalId,
      patientId,
      createdAt,
      deleted = false,
    }: {
      userId: string;
      hospitalId: string;
      patientId: string;
      createdAt: Date;
      deleted?: boolean;
    }) => {
      const log = await at(createdAt, patientId);
      logIds.push(log.id);
      const photo = await prisma.photo.create({
        data: await photoFixture(prisma, {
          hospitalId,
          patientId,
          photoLogId: log.id,
          area: 'left_hand',
          digit: 1,
          mode: 'clinical',
          takenAt: createdAt,
          source: 'camera',
          capturedBy: userId,
          capturedByRole: userId === doctor.id ? 'doctor' : 'hospital_admin',
          originalFileKey: `upload-activity/${randomUUID()}.png`,
          createdAt,
          ...(deleted
            ? {
                status: 'deleted',
                deletedAt: createdAt,
                deletedBy: doctor.id,
                deletionReason: 'upload activity fixture',
              }
            : {}),
        }),
        select: { id: true },
      });
      photoIds.push(photo.id);
    };

    const before = await prisma.photo.count({
      where: {
        hospitalId: hospitalAId,
        capturedBy: doctor.id,
        status: 'active',
        deletedAt: null,
        createdAt: {
          gte: startUtc,
          lt: new Date(startUtc.getTime() + 86_400_000),
        },
      },
    });
    const boundary = new Date(startUtc.getTime() + 30 * 60_000);
    const latestAt = new Date();
    await createPhoto({
      userId: doctor.id,
      hospitalId: hospitalAId,
      patientId: activityPatient.id,
      createdAt: boundary,
    });
    await createPhoto({
      userId: doctor.id,
      hospitalId: hospitalAId,
      patientId: activityPatient.id,
      createdAt: latestAt,
    });
    await createPhoto({
      userId: hospitalAdmin.id,
      hospitalId: hospitalAId,
      patientId: activityPatient.id,
      createdAt: latestAt,
    });
    await createPhoto({
      userId: doctor.id,
      hospitalId: hospitalBId,
      patientId: otherHospitalPatient.id,
      createdAt: latestAt,
    });
    await createPhoto({
      userId: doctor.id,
      hospitalId: hospitalAId,
      patientId: activityPatient.id,
      createdAt: latestAt,
      deleted: true,
    });

    const response = await doctorA.get(`${API}/me/upload-activity`).expect(200);
    const activity = body<{
      localDate: string;
      photosUploadedToday: number;
      lastUploadAt: string;
      uploadStatusCounts: Record<string, number>;
    }>(response);
    expect(activity).toMatchObject({
      localDate,
      photosUploadedToday: before + 2,
      lastUploadAt: latestAt.toISOString(),
    });
    expect(activity.uploadStatusCounts).toEqual({
      uploaded: before + 2,
    });
    await systemAdminBrowser.get(`${API}/me/upload-activity`).expect(403);
  });

  it('streams original photos in a safe ZIP and audits only counts', async () => {
    for (let index = 0; index < 2; index += 1) {
      const capturedAt = new Date(Date.now() - index * 1_000);
      const log = await prisma.photoLog.create({
        data: {
          hospitalId: hospitalAId,
          patientId: uploadActivityPatientId,
          capturedAt,
          capturedBy: doctor.id,
          capturedByRole: 'doctor',
        },
        select: { id: true },
      });
      logIds.push(log.id);
      const key = `upload-activity/zip-${randomUUID()}.png`;
      const photo = await prisma.photo.create({
        data: await photoFixture(prisma, {
          hospitalId: hospitalAId,
          patientId: uploadActivityPatientId,
          photoLogId: log.id,
          area: 'left_hand',
          digit: index + 1,
          mode: 'clinical',
          takenAt: capturedAt,
          source: 'camera',
          capturedBy: doctor.id,
          capturedByRole: 'doctor',
          originalFileKey: key,
        }),
        select: { id: true, originalFileKey: true },
      });
      photoIds.push(photo.id);
      await storage.putObject(photo.originalFileKey, png);
    }

    const eligible = await prisma.photo.findMany({
      where: {
        id: { in: photoIds },
        patientId: uploadActivityPatientId,
        hospitalId: hospitalAId,
        status: 'active',
        deletedAt: null,
        photoLog: { status: 'active', deletedAt: null },
      },
      orderBy: { id: 'asc' },
      take: 2,
      select: { id: true, originalFileKey: true },
    });
    expect(eligible).toHaveLength(2);
    for (const photo of eligible) {
      await storage.putObject(photo.originalFileKey, png);
    }

    const existingAudits = await prisma.auditLog.findMany({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: uploadActivityPatientId,
        action: 'EXPORT',
      },
      select: { changes: true },
    });
    const previousZipAudits = existingAudits.filter(
      ({ changes }) =>
        typeof changes === 'object' &&
        changes !== null &&
        'kind' in changes &&
        changes.kind === 'photos_zip',
    ).length;
    const query = eligible.map(({ id }) => `photoIds=${id}`).join('&');
    const response = (await pdfRequest(
      doctorA,
      `${API}/patients/${uploadActivityPatientId}/exports/photos.zip?${query}`,
    )) as PdfResponse;
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/zip');
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="patient-photos-UA-[A-Za-z0-9_-]+-\d{8}\.zip"$/,
    );
    const entries = await extractZipEntries(pdfBuffer(response));
    const imageNames = [...entries.keys()].filter(
      (name) => name !== 'manifest.csv',
    );
    expect(imageNames).toHaveLength(2);
    for (const name of imageNames) {
      expect(name).toMatch(
        /^UA-[A-Za-z0-9-]+_(LH|RH|LF|RF)-D[1-5]_(Clinical|Dermoscope)_\d{8}-\d{6}_[a-f0-9]{8}\.png$/,
      );
      expect(name).not.toContain('Upload');
      expect(entries.get(name)).toEqual(png);
    }
    const manifest = entries.get('manifest.csv')?.toString('utf8');
    expect(manifest).toContain(
      '"file","position","mode","taken at","captured by"',
    );
    expect(manifest).toContain('Report');
    const audits = await prisma.auditLog.findMany({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: uploadActivityPatientId,
        action: 'EXPORT',
      },
      select: {
        userId: true,
        roleAtTime: true,
        hospitalId: true,
        changes: true,
      },
    });
    const zipAudits = audits.filter(
      ({ changes }) =>
        typeof changes === 'object' &&
        changes !== null &&
        'kind' in changes &&
        changes.kind === 'photos_zip',
    );
    expect(zipAudits).toHaveLength(previousZipAudits + 1);
    expect(zipAudits.at(-1)).toMatchObject({
      userId: doctor.id,
      roleAtTime: 'doctor',
      hospitalId: hospitalAId,
      changes: {
        kind: 'photos_zip',
        format: 'zip',
        logCount: 2,
        photoCount: 2,
      },
    });
    expect(JSON.stringify(zipAudits.at(-1))).not.toContain('Upload');

    const activeZipPhotos = await prisma.photo.findMany({
      where: {
        patientId: uploadActivityPatientId,
        hospitalId: hospitalAId,
        status: 'active',
        deletedAt: null,
        photoLog: { status: 'active', deletedAt: null },
      },
      select: { id: true, originalFileKey: true },
    });
    expect(activeZipPhotos.length).toBeGreaterThan(4);
    for (const photo of activeZipPhotos) {
      await storage.putObject(photo.originalFileKey, png);
    }
    const tooManyFiles = await doctorA.get(
      `${API}/patients/${uploadActivityPatientId}/exports/photos.zip`,
    );
    expect(tooManyFiles.status).toBe(422);
    expect(body<{ code: string }>(tooManyFiles).code).toBe('REPORT_TOO_LARGE');

    for (const photo of eligible) {
      await storage.putObject(photo.originalFileKey, Buffer.alloc(600, 1));
    }
    const tooManyBytes = await doctorA.get(
      `${API}/patients/${uploadActivityPatientId}/exports/photos.zip?${query}`,
    );
    expect(tooManyBytes.status).toBe(422);
    expect(body<{ code: string }>(tooManyBytes).code).toBe('REPORT_TOO_LARGE');
    for (const photo of eligible) {
      await storage.putObject(photo.originalFileKey, png);
    }

    const otherLog = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalBId,
        patientId: otherHospitalPatient.id,
        capturedAt: new Date(),
        capturedBy: doctor.id,
        capturedByRole: 'doctor',
      },
      select: { id: true },
    });
    logIds.push(otherLog.id);
    const otherPhoto = await prisma.photo.create({
      data: await photoFixture(prisma, {
        hospitalId: hospitalBId,
        patientId: otherHospitalPatient.id,
        photoLogId: otherLog.id,
        area: 'left_hand',
        digit: 1,
        mode: 'clinical',
        takenAt: new Date(),
        source: 'camera',
        capturedBy: doctor.id,
        capturedByRole: 'doctor',
        originalFileKey: `upload-activity/${randomUUID()}.png`,
      }),
      select: { id: true },
    });
    photoIds.push(otherPhoto.id);
    await doctorA
      .get(
        `${API}/patients/${uploadActivityPatientId}/exports/photos.zip?photoIds=${otherPhoto.id}`,
      )
      .expect(404);
    await systemAdminBrowser
      .get(
        `${API}/patients/${uploadActivityPatientId}/exports/photos.zip?${query}`,
      )
      .expect(403);
  });
  it('exports the stored signed copy with shared headers, footer, Thai text, and one audit', async () => {
    const signature = await prisma.patientConsent.findFirstOrThrow({
      where: { patientId: reportPatient.id, hospitalId: hospitalAId },
      select: { id: true, signatureFileKey: true },
    });
    const storageRead = jest.spyOn(storage, 'getObject');
    const response = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/consent?pageSize=letter&lang=en`,
    )) as PdfResponse;
    expect(storageRead).toHaveBeenCalledWith(signature.signatureFileKey);
    storageRead.mockRestore();
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="patient-consent-RP-[A-Za-z0-9_-]+-\d{8}\.pdf"$/,
    );
    expect(response.headers['content-disposition']).not.toContain(
      reportPatient.firstName,
    );
    expect(response.headers['cache-control']).toBe('no-store');

    const buffer = pdfBuffer(response);
    expect(buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(signature.signatureFileKey).toBeTruthy();
    expect(buffer.includes(Buffer.from(signature.signatureFileKey!))).toBe(
      false,
    );

    const pages = await extractPages(buffer);
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.length).toBeGreaterThan(1);
    for (let index = 0; index < pages.length; index += 1) {
      expect(pages[index]).toContain(hospitalAName);
      expect(pages[index]).toContain(reportPatient.patientHn);
      expect(pages[index]).toContain(reportPatient.firstName);
      expect(pages[index]).toContain(
        'CONFIDENTIAL: Contains protected patient health information. Handle securely.',
      );
      expect(pages[index]).toContain(`Page ${index + 1} of ${pages.length}`);
      expect(pages[index]).toContain('Produced by');
    }
    const text = pages.join('\n');
    expect(text).toContain('Signed consent document');
    expect(text).toContain('Statement version');
    expect(text).toContain('Superseded');
    expect(text).toContain('ข้าพเจ้ายินยอมให้โรงพยาบาลบันทึกภาพเล็บ');
    expect(text).not.toContain(newerStatementText);
    expect(text).toContain('parent');
    expect(text).toContain(reportPatient.lastName);

    const rows = await prisma.auditLog.findMany({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        action: 'EXPORT',
      },
      orderBy: { occurredAt: 'asc' },
      select: {
        userId: true,
        roleAtTime: true,
        hospitalId: true,
        itemType: true,
        itemId: true,
        changes: true,
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: doctor.id,
      roleAtTime: 'doctor',
      hospitalId: hospitalAId,
      itemType: 'consent',
      itemId: signature.id,
      changes: { kind: 'consent_report', format: 'pdf' },
    });
  });

  it('exports only active logs and photos and defaults to the saved Thai preference', async () => {
    const diagnosis = await prisma.patientDiagnosisHistory.findFirstOrThrow({
      where: {
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        endedAt: null,
      },
      select: { id: true },
    });
    await doctorA
      .patch(`${API}/patients/${reportPatient.id}/diagnoses/${diagnosis.id}`)
      .send({
        label: 'Edited Onychomycosis',
        expectedVersion: 1,
      })
      .expect(200);
    const response = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/summary`,
    )) as PdfResponse;
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="patient-summary-RP-[A-Za-z0-9_-]+-\d{8}\.pdf"$/,
    );
    expect(response.headers['cache-control']).toBe('no-store');
    const buffer = pdfBuffer(response);
    expect(buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(buffer.includes(Buffer.from(profilePhotoKey))).toBe(false);

    const pages = await extractPages(buffer);
    expect(pages.length).toBeGreaterThan(1);
    for (let index = 0; index < pages.length; index += 1) {
      expect(pages[index]).toContain(hospitalAName);
      expect(pages[index]).toContain(reportPatient.patientHn);
      expect(pages[index]).toContain(reportPatient.firstName);
      expect(pages[index]).toContain('เอกสารลับ');
      expect(pages[index]).toContain('จัดทําโดย');
      expect(pages[index]).toContain('Reportdoctor');
      expect(pages[index]).toContain(`หน้า ${index + 1} จาก ${pages.length}`);
    }
    const text = pages.join('\n');
    expect(text).toContain('Edited Onychomycosis');
    expect(text).toContain('บันทึกภาพ: 12');
    expect(text).toContain('จํานวนภาพ: 12');
    expect(text).toContain('2533');
    expect(text).toContain('ภาพคลินิก');
    expect(text).toContain('ภาพเดอร์โมสโคป');
    expect(text).toContain('left_hand');
    expect(text).not.toContain('right_foot');
    expect(text).not.toContain(privateTagName);
    expect(text).not.toContain('private');
    expect(text).toContain('ถูกแทนที่');
    expect(text).toContain('+66123456789');
    expect(text).toContain(
      `patient-${reportPatient.firstName.slice(-10)}@naillog.test`,
    );

    const rows = await prisma.auditLog.findMany({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        action: 'EXPORT',
      },
      orderBy: { occurredAt: 'asc' },
      select: {
        userId: true,
        roleAtTime: true,
        hospitalId: true,
        itemType: true,
        itemId: true,
        changes: true,
      },
    });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      userId: doctor.id,
      roleAtTime: 'doctor',
      hospitalId: hospitalAId,
      itemType: 'patient',
      itemId: reportPatient.id,
      changes: { kind: 'patient_summary', format: 'pdf' },
    });
  });

  it('exports filtered grouped photos, notes and page layouts without deleted data', async () => {
    const reportLog = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        capturedAt: new Date('2026-11-25T10:00:00.000Z'),
        capturedBy: doctor.id,
        capturedByRole: 'doctor',
      },
      select: { id: true },
    });
    logIds.push(reportLog.id);
    const fixturePhotos: Array<{ id: string; originalFileKey: string }> = [];
    const positions = [
      { area: 'left_hand', digit: 1, mode: 'clinical' },
      { area: 'right_hand', digit: 2, mode: 'dermoscope' },
      { area: 'left_foot', digit: 3, mode: 'clinical' },
      { area: 'right_foot', digit: 4, mode: 'dermoscope' },
      { area: 'left_hand', digit: 5, mode: 'clinical' },
    ];
    for (const [index, position] of positions.entries()) {
      const photo = await prisma.photo.create({
        data: await photoFixture(prisma, {
          hospitalId: hospitalAId,
          patientId: reportPatient.id,
          photoLogId: reportLog.id,
          ...position,
          takenAt: new Date(`2026-11-25T10:0${index}:00.000Z`),
          source: 'camera',
          capturedBy: doctor.id,
          capturedByRole: 'doctor',
          originalFileKey: `report-fixture/photo-report-${reportLog.id}-${index}.png`,
          contentType: 'image/png',
          ...(index === 0
            ? {
                cropSettings: { x: 1, y: 1, width: 1, height: 1 },
                rotationDegrees: 90,
              }
            : {}),
        }),
        select: { id: true, originalFileKey: true },
      });
      fixturePhotos.push(photo);
      photoIds.push(photo.id);
      await storage.putObject(photo.originalFileKey, png);
    }

    const activeNoteText = 'สังเกตเล็บมีรอยสีขาว';
    const activeNote = await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: reportLog.id,
        authorId: doctor.id,
        authorRole: 'doctor',
        currentText: activeNoteText,
      },
      select: { id: true },
    });
    noteIds.push(activeNote.id);
    const deletedNote = await prisma.note.create({
      data: {
        hospitalId: hospitalAId,
        photoLogId: reportLog.id,
        authorId: doctor.id,
        authorRole: 'doctor',
        currentText: 'deleted-report-note-must-not-appear',
        status: 'deleted',
        deletedAt: new Date(),
        deletedBy: doctor.id,
      },
      select: { id: true },
    });
    noteIds.push(deletedNote.id);

    const exportCountBefore = await prisma.auditLog.count({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        action: 'EXPORT',
      },
    });
    const onePerPage = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?logIds=${reportLog.id}&photosPerPage=1&lang=en`,
    )) as PdfResponse;
    expect(onePerPage.status).toBe(200);
    const onePerPageBuffer = pdfBuffer(onePerPage);
    expect(onePerPageBuffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(onePerPage.headers['content-type']).toContain('application/pdf');
    expect(onePerPage.headers['content-disposition']).toMatch(
      /^attachment; filename="patient-photos-RP-[A-Za-z0-9_-]+-\d{8}\.pdf"$/,
    );
    expect(onePerPage.headers['cache-control']).toBe('no-store');
    for (const photo of fixturePhotos) {
      expect(
        onePerPageBuffer.includes(Buffer.from(photo.originalFileKey)),
      ).toBe(false);
    }
    const onePerPageTexts = await extractPages(onePerPageBuffer);
    expect(onePerPageTexts.length).toBeGreaterThanOrEqual(5);
    for (let index = 0; index < onePerPageTexts.length; index += 1) {
      expect(onePerPageTexts[index]).toContain(hospitalAName);
      expect(onePerPageTexts[index]).toContain(reportPatient.patientHn);
      expect(onePerPageTexts[index]).toContain('Produced by');
      expect(onePerPageTexts[index]).toContain('CONFIDENTIAL');
      expect(onePerPageTexts[index]).toContain(
        `Page ${index + 1} of ${onePerPageTexts.length}`,
      );
    }
    const onePerPageText = onePerPageTexts.join('\n').normalize('NFC');
    expect(onePerPageText).toContain(activeNoteText.normalize('NFC'));
    expect(onePerPageText).not.toContain('deleted-report-note-must-not-appear');

    const fourPerPage = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?logIds=${reportLog.id}&photosPerPage=4&lang=en`,
    )) as PdfResponse;
    expect((await extractPages(pdfBuffer(fourPerPage))).length).toBeLessThan(
      onePerPageTexts.length,
    );

    const filtered = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?logIds=${reportLog.id}&areas=left_hand,right_hand&digits=1&digits=2&modes=clinical,dermoscope&lang=en`,
    )) as PdfResponse;
    const filteredText = (await extractPages(pdfBuffer(filtered))).join('\n');
    expect(filtered.status).toBe(200);
    expect(filteredText).toContain('Digit 1');
    expect(filteredText).toContain('Digit 2');
    expect(filteredText).not.toContain('Digit 3');
    expect(filteredText).toContain('Clinical');
    expect(filteredText).toContain('Dermoscope');

    const allPhotos = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?photosPerPage=6&lang=en`,
    )) as PdfResponse;
    expect(allPhotos.status).toBe(200);
    const allPhotosBuffer = pdfBuffer(allPhotos);
    const allPhotosText = (await extractPages(allPhotosBuffer)).join('\n');
    expect(allPhotosText).not.toContain('Right foot Digit 2');
    for (const photo of fixturePhotos) {
      expect(allPhotosBuffer.includes(Buffer.from(photo.originalFileKey))).toBe(
        false,
      );
    }

    const empty = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?logIds=${reportLog.id}&areas=right_foot&digits=5&lang=en`,
    )) as PdfResponse;
    expect(empty.status).toBe(422);
    expect(pdfBuffer(empty).toString()).toContain('REPORT_EMPTY');
    const unknownLog = await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?logIds=${randomUUID()}`,
    );
    expect(unknownLog.status).toBe(404);
    const deletedLog = await prisma.photoLog.findFirstOrThrow({
      where: {
        patientId: reportPatient.id,
        hospitalId: hospitalAId,
        status: 'deleted',
      },
      select: { id: true },
    });
    const deletedLogResponse = await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?logIds=${deletedLog.id}`,
    );
    expect(deletedLogResponse.status).toBe(404);
    const deletedPhotoResponse = await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?logIds=${logIds[0]}&areas=right_foot&digits=2`,
    );
    expect(deletedPhotoResponse.status).toBe(422);
    const invalidFilter = await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?areas=not_an_area`,
    );
    expect(invalidFilter.status).toBe(400);

    const capLog = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        capturedAt: new Date(),
        capturedBy: doctor.id,
        capturedByRole: 'doctor',
      },
      select: { id: true },
    });
    logIds.push(capLog.id);
    for (let index = 0; index < 41; index += 1) {
      const photo = await prisma.photo.create({
        data: await photoFixture(prisma, {
          hospitalId: hospitalAId,
          patientId: reportPatient.id,
          photoLogId: capLog.id,
          area: 'left_hand',
          digit: 1,
          mode: 'clinical',
          takenAt: new Date(),
          source: 'camera',
          capturedBy: doctor.id,
          capturedByRole: 'doctor',
          originalFileKey: `report-fixture/capped-${capLog.id}-${index}.heic`,
        }),
        select: { id: true },
      });
      photoIds.push(photo.id);
    }
    const tooLarge = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/photos?logIds=${capLog.id}`,
    )) as PdfResponse;
    expect(tooLarge.status).toBe(422);
    expect(pdfBuffer(tooLarge).toString()).toContain('REPORT_TOO_LARGE');

    const audits = await prisma.auditLog.findMany({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        action: 'EXPORT',
      },
      orderBy: { occurredAt: 'asc' },
      select: { roleAtTime: true, changes: true },
    });
    const photoReportAudits = audits.filter(
      ({ changes }) =>
        typeof changes === 'object' &&
        changes !== null &&
        !Array.isArray(changes) &&
        changes.kind === 'photo_report',
    );
    expect(photoReportAudits).toHaveLength(4);
    const filteredAudit = photoReportAudits.find(
      ({ changes }) =>
        typeof changes === 'object' &&
        changes !== null &&
        !Array.isArray(changes) &&
        changes.photoCount === 2,
    );
    expect(filteredAudit).toMatchObject({
      roleAtTime: 'doctor',
      changes: {
        kind: 'photo_report',
        format: 'pdf',
        logCount: 1,
        photoCount: 2,
        noteCount: 1,
      },
    });
    const allPhotosAudit = photoReportAudits.find(
      ({ changes }) =>
        typeof changes === 'object' &&
        changes !== null &&
        !Array.isArray(changes) &&
        changes.photoCount === 17,
    );
    expect(allPhotosAudit).toMatchObject({
      changes: {
        kind: 'photo_report',
        format: 'pdf',
        logCount: 13,
        photoCount: 17,
        noteCount: 1,
      },
    });
    const auditText = JSON.stringify(photoReportAudits);
    expect(auditText).not.toContain(reportPatient.firstName);
    expect(auditText).not.toContain(activeNoteText);
    expect(auditText).not.toContain(fixturePhotos[0].originalFileKey);
    expect(audits).toHaveLength(exportCountBefore + 4);

    const photoAuditFailure = jest
      .spyOn(audit, 'record')
      .mockRejectedValueOnce(new Error('simulated photo report audit failure'));
    try {
      const failed = (await pdfRequest(
        doctorA,
        `${API}/patients/${reportPatient.id}/reports/photos?logIds=${reportLog.id}&lang=en`,
      )) as PdfResponse;
      expect(failed.status).toBe(500);
      expect(pdfBuffer(failed).toString()).not.toContain('%PDF');
      expect(pdfBuffer(failed).toString()).not.toContain(
        fixturePhotos[0].originalFileKey,
      );
    } finally {
      photoAuditFailure.mockRestore();
    }
  });

  it('creates side-by-side comparisons, validates selection and uses placeholders for missing images', async () => {
    const photos = await prisma.photo.findMany({
      where: {
        patientId: reportPatient.id,
        hospitalId: hospitalAId,
        status: 'active',
        deletedAt: null,
        photoLog: { status: 'active', deletedAt: null },
      },
      orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
      select: { id: true, originalFileKey: true, photoLogId: true },
    });
    const chosen = photos.slice(0, 4);
    const query = chosen.map(({ id }) => id).join(',');
    const comparison = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/comparison?photoIds=${query}&lang=en`,
    )) as PdfResponse;
    expect(comparison.status).toBe(200);
    expect(pdfBuffer(comparison).subarray(0, 4).toString('ascii')).toBe('%PDF');
    const comparisonBuffer = pdfBuffer(comparison);
    const comparisonPages = await extractPages(comparisonBuffer);
    const comparisonText = comparisonPages.join('\n');
    expect(comparisonText).toContain('Photo comparison');
    expect(comparisonText).toContain('Difference from previous');
    expect(comparisonText).toContain('Clinical');
    expect(comparisonPages).toHaveLength(1);
    expect(comparisonPages[0]).toContain(hospitalAName);
    expect(comparisonPages[0]).toContain(reportPatient.patientHn);
    expect(comparisonPages[0]).toContain('Produced by');
    expect(comparisonPages[0]).toContain('CONFIDENTIAL');
    for (const photo of chosen) {
      expect(
        comparisonBuffer.includes(Buffer.from(photo.originalFileKey)),
      ).toBe(false);
    }
    await systemAdminBrowser
      .get(
        `${API}/patients/${reportPatient.id}/reports/photos?logIds=${photos[0].photoLogId}`,
      )
      .expect(403);
    await systemAdminBrowser
      .get(
        `${API}/patients/${reportPatient.id}/reports/comparison?photoIds=${chosen[0].id},${chosen[1].id}`,
      )
      .expect(403);

    const tooFew = await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/comparison?photoIds=${chosen[0].id}`,
    );
    expect(tooFew.status).toBe(400);
    const tooMany = await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/comparison?photoIds=${photos
        .slice(0, 5)
        .map(({ id }) => id)
        .join(',')}`,
    );
    expect(tooMany.status).toBe(400);
    const otherPhoto = await prisma.photo
      .findFirstOrThrow({
        where: {
          patientId: otherHospitalPatient.id,
          hospitalId: hospitalBId,
          status: 'active',
        },
        select: { id: true },
      })
      .catch(async () => {
        const log = await prisma.photoLog.create({
          data: {
            hospitalId: hospitalBId,
            patientId: otherHospitalPatient.id,
            capturedAt: new Date(),
            capturedBy: doctor.id,
            capturedByRole: 'doctor',
          },
          select: { id: true },
        });
        logIds.push(log.id);
        const photo = await prisma.photo.create({
          data: await photoFixture(prisma, {
            hospitalId: hospitalBId,
            patientId: otherHospitalPatient.id,
            photoLogId: log.id,
            area: 'left_hand',
            digit: 1,
            mode: 'clinical',
            takenAt: new Date(),
            source: 'camera',
            capturedBy: doctor.id,
            capturedByRole: 'doctor',
            originalFileKey: `report-fixture/other-hospital-${log.id}.png`,
          }),
          select: { id: true },
        });
        photoIds.push(photo.id);
        return photo;
      });
    await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/comparison?photoIds=${chosen[0].id},${otherPhoto.id}`,
    ).then((response) => expect(response.status).toBe(404));

    const placeholderPhoto = chosen[0];
    const originalPhoto = await prisma.photo.findUniqueOrThrow({
      where: { id: placeholderPhoto.id },
    });
    await prisma.photo.update({
      where: { id: placeholderPhoto.id },
      data: {
        originalFileKey: `report-fixture/missing-${placeholderPhoto.id}.heic`,
        displayFileKey: null,
        thumbnailFileKey: null,
      },
    });
    try {
      const response = (await pdfRequest(
        doctorA,
        `${API}/patients/${reportPatient.id}/reports/photos?logIds=${placeholderPhoto.photoLogId}&areas=${
          (
            await prisma.photo.findUniqueOrThrow({
              where: { id: placeholderPhoto.id },
              select: { area: true },
            })
          ).area
        }&lang=en`,
      )) as PdfResponse;
      const text = (await extractPages(pdfBuffer(response))).join('\n');
      expect(response.status).toBe(200);
      expect(text).toContain('Image unavailable');
    } finally {
      await prisma.photo.update({
        where: { id: placeholderPhoto.id },
        data: {
          originalFileKey: originalPhoto.originalFileKey,
          displayFileKey: originalPhoto.displayFileKey,
          thumbnailFileKey: originalPhoto.thumbnailFileKey,
        },
      });
    }

    const comparisonAudit = await prisma.auditLog.findFirstOrThrow({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        action: 'EXPORT',
        changes: { path: ['kind'], equals: 'comparison_sheet' },
      },
      select: { roleAtTime: true, changes: true },
    });
    expect(comparisonAudit).toMatchObject({
      roleAtTime: 'doctor',
      changes: {
        kind: 'comparison_sheet',
        format: 'pdf',
        photoCount: 4,
      },
    });
    expect(
      await prisma.auditLog.count({
        where: {
          userId: doctor.id,
          hospitalId: hospitalAId,
          patientId: reportPatient.id,
          action: 'EXPORT',
          changes: { path: ['kind'], equals: 'comparison_sheet' },
        },
      }),
    ).toBe(1);
  });

  it('shows withdrawn consent and its date/reason in the consent report', async () => {
    const reason = `withdrawal-${randomUUID()}`;
    await doctorA
      .post(`${API}/patients/${reportPatient.id}/consent/withdraw`)
      .send({ reason })
      .expect(201);
    const response = (await pdfRequest(
      doctorA,
      `${API}/patients/${reportPatient.id}/reports/consent?lang=en`,
    )) as PdfResponse;
    const text = (await extractPages(pdfBuffer(response))).join('\n');
    expect(text).toContain('Withdrawn');
    expect(text).toContain(reason);
    expect(text).toContain('Withdrawal date and time');
    const rows = await prisma.auditLog.findMany({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        action: 'EXPORT',
        changes: { path: ['kind'], equals: 'consent_report' },
      },
      orderBy: { occurredAt: 'asc' },
      select: { changes: true },
    });
    expect(rows).toHaveLength(2);
    expect(rows[1].changes).toEqual({
      kind: 'consent_report',
      format: 'pdf',
    });
  });

  it('uses a labelled placeholder when the stored signature image is missing', async () => {
    const consent = await prisma.patientConsent.findFirstOrThrow({
      where: { patientId: reportPatient.id, hospitalId: hospitalAId },
      select: { signatureFileKey: true },
    });
    if (!consent.signatureFileKey) throw new Error('Missing fixture signature');
    await storage.removeObject(consent.signatureFileKey);
    try {
      const response = (await pdfRequest(
        doctorA,
        `${API}/patients/${reportPatient.id}/reports/consent?lang=en`,
      )) as PdfResponse;
      expect(response.status).toBe(200);
      const text = (await extractPages(pdfBuffer(response))).join('\n');
      expect(text).toContain('Image unavailable');
    } finally {
      await storage.putObject(consent.signatureFileKey, png);
    }
  });

  it('returns indistinguishable 404s for cross-hospital, missing, and deleted patients and denies system admins', async () => {
    const crossHospital = await doctorA.get(
      `${API}/patients/${otherHospitalPatient.id}/reports/summary`,
    );
    const missing = await doctorA.get(
      `${API}/patients/${randomUUID()}/reports/summary`,
    );
    const deleted = await doctorA.get(
      `${API}/patients/${deletedPatientId}/reports/summary`,
    );
    expect(crossHospital.status).toBe(404);
    expect(crossHospital.body).toEqual(missing.body);
    expect(deleted.status).toBe(404);
    expect(deleted.body).toEqual(missing.body);
    await doctorB
      .get(`${API}/patients/${reportPatient.id}/reports/summary`)
      .expect(404);
    await systemAdminBrowser
      .get(`${API}/patients/${reportPatient.id}/reports/summary`)
      .expect(403);
  });

  it('returns 503 with Retry-After when report concurrency is exhausted', async () => {
    const before = await prisma.auditLog.count({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        action: 'EXPORT',
      },
    });
    const storageSpy = jest
      .spyOn(storage, 'getObject')
      .mockImplementation(async (key) => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        const object = storage.objects.get(key);
        return object ? Buffer.from(object) : null;
      });
    const responses = await Promise.all(
      Array.from({ length: 3 }, () =>
        pdfRequest(
          doctorA,
          `${API}/patients/${reportPatient.id}/reports/summary`,
        ),
      ),
    );
    const busy = responses.find(({ status }) => status === 503);
    expect(busy).toBeDefined();
    expect(busy?.headers['retry-after']).toBe('1');
    expect(responses.filter(({ status }) => status === 200)).toHaveLength(2);
    expect(
      await prisma.auditLog.count({
        where: {
          userId: doctor.id,
          hospitalId: hospitalAId,
          patientId: reportPatient.id,
          action: 'EXPORT',
        },
      }),
    ).toBe(before + 2);
    storageSpy.mockRestore();
  });

  it('does not deliver a generated PDF or audit-success row when the audit write fails', async () => {
    const before = await prisma.auditLog.count({
      where: {
        userId: doctor.id,
        hospitalId: hospitalAId,
        patientId: reportPatient.id,
        action: 'EXPORT',
      },
    });
    const auditFailure = jest
      .spyOn(audit, 'record')
      .mockRejectedValueOnce(new Error('simulated report audit failure'));
    try {
      const response = (await pdfRequest(
        doctorA,
        `${API}/patients/${reportPatient.id}/reports/summary?lang=en`,
      )) as PdfResponse;
      expect(response.status).toBe(500);
      expect(response.headers['content-type']).toContain('application/json');
      expect(pdfBuffer(response).subarray(0, 4).toString('ascii')).not.toBe(
        '%PDF',
      );
      expect(
        Buffer.from(JSON.stringify(response.body)).includes(
          Buffer.from(profilePhotoKey),
        ),
      ).toBe(false);
    } finally {
      auditFailure.mockRestore();
    }
    expect(
      await prisma.auditLog.count({
        where: {
          userId: doctor.id,
          hospitalId: hospitalAId,
          patientId: reportPatient.id,
          action: 'EXPORT',
        },
      }),
    ).toBe(before);
  });
});
