import { VersioningType, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditAction, AuditItemType } from '../src/audit/audit.constants';
import { AuditService } from '../src/audit/audit.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const PASSWORD = 'Password123';
const MAX_FILE_BYTES = 25 * 1024 * 1024;
type Browser = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type UploadOptions = {
  area?: string;
  digit?: string;
  mode?: string;
  takenAt?: string;
  source?: string;
  clientSessionId?: string;
  idempotencyKey?: string;
  deviceType?: string;
  cropSettings?: Record<string, unknown>;
  rotationDegrees?: string;
  startNewLog?: string;
  file?: Buffer;
  filename?: string;
};
type PhotoResponse = {
  id: string;
  photoLogId: string;
  fileName: string;
  originalUrl: string;
  displayUrl: string;
  thumbnailUrl: string | null;
};

function body<T>(response: { body: unknown }): T {
  return response.body as T;
}

describe('Photo logs and gallery (real PostgreSQL; BR-02/09/10/11; FR-OFF-01/FR-SAVE-03/FR-SAVE-04/FR-LOG/FR-GAL)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let doctor: TestUser;
  let staff: TestUser;
  let admin: TestUser;
  let systemAdmin: TestUser;
  let multi: TestUser;
  let hospitalAId: string;
  let hospitalBId: string;
  let patientId: string;
  let validConsentVersionId: string;
  let validConsentText: string;
  let image: Buffer;
  let testSuiteStartedAt = new Date();
  let baselineSessionIds = new Set<string>();
  const storage = new InMemoryStorageFake();
  const createdPhotoIds = new Set<string>();
  const createdLogIds = new Set<string>();
  const createdNoteIds = new Set<string>();
  const createdPatientIds = new Set<string>();

  beforeAll(async () => {
    testSuiteStartedAt = new Date();
    const module = await Test.createTestingModule({ imports: [AppModule] })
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

    const users = await prisma.userEmailAddress.findMany({
      where: {
        email: {
          in: [
            'doctor-a@naillog.test',
            'staff-a@naillog.test',
            'admin-a@naillog.test',
            'sysadmin@naillog.test',
            'multi-a@naillog.test',
          ],
        },
      },
      select: { email: true, userId: true },
    });
    const byEmail = new Map(users.map(({ email, userId }) => [email, userId]));
    const getUser = (email: string): TestUser => {
      const id = byEmail.get(email);
      if (!id) throw new Error('Seed TEST_DATABASE_URL before e2e tests');
      return { id, email };
    };
    doctor = getUser('doctor-a@naillog.test');
    staff = getUser('staff-a@naillog.test');
    admin = getUser('admin-a@naillog.test');
    systemAdmin = getUser('sysadmin@naillog.test');
    multi = getUser('multi-a@naillog.test');
    const existingSessions = await prisma.userSession.findMany({
      where: {
        userId: {
          in: [doctor.id, staff.id, admin.id, systemAdmin.id, multi.id],
        },
      },
      select: { id: true },
    });
    baselineSessionIds = new Set(existingSessions.map(({ id }) => id));

    const hospitals = await prisma.hospital.findMany({
      where: { nameEn: { in: ['Naillog Hospital A', 'Naillog Hospital B'] } },
      select: { id: true, nameEn: true },
    });
    hospitalAId = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital A',
    )!.id;
    hospitalBId = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital B',
    )!.id;
    if (!hospitalAId || !hospitalBId) {
      throw new Error('Seed TEST_DATABASE_URL before e2e tests');
    }

    const patient = await prisma.patient.findFirst({
      where: { hospitalId: hospitalAId, patientHn: 'A-001', status: 'active' },
      select: { id: true },
    });
    if (!patient) throw new Error('Seed Patient Alpha before e2e tests');
    patientId = patient.id;

    const consent = await prisma.consentStatementVersion.findFirstOrThrow({
      where: { hospitalId: hospitalAId, status: 'published' },
      include: {
        translations: {
          where: { languageCode: 'en' },
          select: { statementText: true },
        },
      },
    });
    validConsentVersionId = consent.id;
    validConsentText = consent.translations[0].statementText;

    image = await sharp({
      create: {
        width: 32,
        height: 24,
        channels: 3,
        background: { r: 40, g: 100, b: 180 },
      },
    })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    if (prisma) {
      const seededUserIds = [
        doctor.id,
        staff.id,
        admin.id,
        systemAdmin.id,
        multi.id,
      ];
      if (createdNoteIds.size) {
        const cleanedAt = new Date();
        await prisma.note.updateMany({
          where: { id: { in: [...createdNoteIds] } },
          data: {
            status: 'deleted',
            deletedAt: cleanedAt,
            deletedBy: doctor.id,
          },
        });
      }
      const allNotesInCreatedLogs = createdLogIds.size
        ? await prisma.note.findMany({
            where: { photoLogId: { in: [...createdLogIds] } },
            select: { photoId: true, photoLogId: true },
          })
        : [];
      const photoIdsReferencedByNotes = new Set(
        allNotesInCreatedLogs.flatMap((note) =>
          note.photoId ? [note.photoId] : [],
        ),
      );
      const logIdsWithNotes = new Set(
        allNotesInCreatedLogs.map(({ photoLogId }) => photoLogId),
      );
      const cleanedAt = new Date();
      if (photoIdsReferencedByNotes.size) {
        await prisma.photo.updateMany({
          where: { id: { in: [...photoIdsReferencedByNotes] } },
          data: {
            status: 'deleted',
            deletedAt: cleanedAt,
            deletedBy: doctor.id,
            deletionReason: 'E2E test cleanup',
          },
        });
      }
      const photosToDelete = [...createdPhotoIds].filter(
        (id) => !photoIdsReferencedByNotes.has(id),
      );
      if (photosToDelete.length) {
        await prisma.photo.deleteMany({
          where: { id: { in: photosToDelete } },
        });
      }
      if (logIdsWithNotes.size) {
        await prisma.photoLog.updateMany({
          where: { id: { in: [...logIdsWithNotes] } },
          data: {
            status: 'deleted',
            deletedAt: cleanedAt,
            deletedBy: doctor.id,
            deletionReason: 'E2E test cleanup',
          },
        });
      }
      const logsToDelete = [...createdLogIds].filter(
        (id) => !logIdsWithNotes.has(id),
      );
      if (logsToDelete.length) {
        await prisma.photoLog.deleteMany({
          where: { id: { in: logsToDelete } },
        });
      }
      const leftoverFixturePatients = await prisma.patient.findMany({
        where: {
          hospitalId: hospitalAId,
          createdBy: doctor.id,
          firstName: 'Photo',
          lastName: 'Test',
          patientHn: { startsWith: 'PT-' },
          status: 'active',
        },
        select: { id: true },
      });
      const patientsToSoftDelete = new Set([
        ...createdPatientIds,
        ...leftoverFixturePatients.map(({ id }) => id),
      ]);
      if (patientsToSoftDelete.size) {
        const adminBrowser = await login(admin, 'hospital-admin');
        for (const id of patientsToSoftDelete) {
          const current = await prisma.patient.findFirst({
            where: { id, hospitalId: hospitalAId, status: 'active' },
            select: { id: true },
          });
          if (current) {
            await adminBrowser
              .delete(`${API}/patients/${id}`)
              .send({ reason: 'Photo-log e2e test cleanup' })
              .expect(200);
          }
        }
      }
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
    }
    storage.objects.clear();
    await app?.close();
  });

  async function login(
    user: TestUser,
    route: 'app' | 'hospital-admin' | 'system-admin' = 'app',
    hospitalId = hospitalAId,
  ): Promise<Browser> {
    const browser = request.agent(app.getHttpServer());
    const result = await browser
      .post(`${API}/auth/${route}/login`)
      .send({ identifier: user.email, password: PASSWORD })
      .expect(200);
    const login = body<{
      requiresHospitalChoice?: boolean;
      loginTicket?: string;
    }>(result);
    if (login.requiresHospitalChoice) {
      await browser
        .post(`${API}/auth/select-hospital`)
        .send({ loginTicket: login.loginTicket, hospitalId })
        .expect(200);
    }
    return browser;
  }

  async function createPatient(consentStatus?: 'valid' | 'withdrawn') {
    const id = randomUUID();
    await prisma.patient.create({
      data: {
        id,
        hospitalId: hospitalAId,
        patientHn: `PT-${randomUUID().slice(0, 10)}`,
        firstName: 'Photo',
        lastName: 'Test',
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
    });
    createdPatientIds.add(id);
    if (consentStatus) {
      await prisma.patientConsent.create({
        data: {
          hospitalId: hospitalAId,
          patientId: id,
          consentStatementVersionId: validConsentVersionId,
          languageCode: 'en',
          exactStatementText: validConsentText,
          statementTextSha256: createHash('sha256')
            .update(validConsentText, 'utf8')
            .digest('hex'),
          signerName: 'Test Patient',
          signerRole: 'patient',
          obtainedBy: doctor.id,
          obtainedByRole: 'doctor',
          consentedAt: new Date(),
          status: consentStatus,
          ...(consentStatus === 'withdrawn'
            ? {
                withdrawnAt: new Date(),
                withdrawnBy: doctor.id,
                withdrawnByRole: 'doctor',
              }
            : {}),
        },
      });
    }
    return id;
  }

  function upload(
    browser: Browser,
    targetPatientId = patientId,
    options: UploadOptions = {},
  ) {
    const metadata = {
      area: options.area ?? 'left_hand',
      digit: options.digit ?? '1',
      mode: options.mode ?? 'clinical',
      takenAt: options.takenAt ?? '2026-11-25T10:00:00.000Z',
      source: options.source ?? 'camera',
      clientSessionId: options.clientSessionId ?? randomUUID(),
      idempotencyKey: options.idempotencyKey ?? randomUUID(),
    };
    const test = browser
      .post(`${API}/patients/${targetPatientId}/photos`)
      .attach('file', options.file ?? image, options.filename ?? 'capture.png');
    for (const [key, value] of Object.entries(metadata)) test.field(key, value);
    if (options.deviceType) test.field('deviceType', options.deviceType);
    if (options.cropSettings) {
      test.field('cropSettings', JSON.stringify(options.cropSettings));
    }
    if (options.rotationDegrees) {
      test.field('rotationDegrees', options.rotationDegrees);
    }
    test.field('startNewLog', options.startNewLog ?? 'true');
    return test;
  }

  function trackPhoto(response: { body: unknown }): PhotoResponse {
    const photo = body<PhotoResponse>(response);
    createdPhotoIds.add(photo.id);
    createdLogIds.add(photo.photoLogId);
    return photo;
  }

  function trackNote(response: { body: unknown }): {
    id: string;
    photoLogId: string;
    createdAt: string;
  } {
    const note = body<{
      id: string;
      photoLogId: string;
      createdAt: string;
    }>(response);
    createdNoteIds.add(note.id);
    return note;
  }

  it('allows doctors and staff to capture but denies hospital admins', async () => {
    const doctorBrowser = await login(doctor);
    const doctorPhoto = trackPhoto(
      await upload(doctorBrowser, patientId, {
        deviceType: 'e2e-device',
        cropSettings: { x: 2, y: 3, width: 20, height: 18 },
        rotationDegrees: '90',
        filename: 'spoofed.jpg',
      }).expect(201),
    );
    expect(doctorPhoto.originalUrl).toContain('/presigned/');
    // Readable name: HN_Area-Digit_Mode_Bangkok time_id (storage keys stay ID-based).
    expect(doctorPhoto.fileName).toMatch(
      /^[A-Za-z0-9-]+_(LH|RH|LF|RF)-D[1-5]_(Clinical|Dermoscope)_\d{8}-\d{6}_[a-f0-9]{8}\.png$/,
    );
    expect(
      doctorPhoto.fileName.endsWith(`_${doctorPhoto.id.slice(0, 8)}.png`),
    ).toBe(true);
    expect(doctorPhoto.originalUrl).toContain(
      `filename=${encodeURIComponent(doctorPhoto.fileName)}`,
    );
    expect(new URL(doctorPhoto.originalUrl).host).toBe('object-storage.test');
    const photoRow = await prisma.photo.findUniqueOrThrow({
      where: { id: doctorPhoto.id },
    });
    expect(photoRow.contentType).toBe('image/png');
    expect(photoRow.originalWidthPixels).toBe(32);
    // The readable name is stored with the photo (photos.file_name).
    expect(photoRow.fileName).toBe(doctorPhoto.fileName);
    expect(photoRow.originalHeightPixels).toBe(24);
    expect(photoRow.deviceType).toBe('e2e-device');
    expect(photoRow.cropSettings).toEqual({
      x: 2,
      y: 3,
      width: 20,
      height: 18,
    });
    expect(photoRow.rotationDegrees).toBe(90);
    const original = [...storage.objects.entries()].find(([key]) =>
      key.endsWith(`/photos/${doctorPhoto.id}/original.png`),
    )?.[1];
    expect(original).toEqual(image);
    const thumbnail = [...storage.objects.entries()].find(([key]) =>
      key.endsWith(`/photos/${doctorPhoto.id}/thumbnail.jpg`),
    )?.[1];
    expect(thumbnail).toBeDefined();
    const thumbnailMetadata = await sharp(thumbnail).metadata();
    expect(thumbnailMetadata.width).toBeLessThanOrEqual(400);
    expect(thumbnailMetadata.height).toBeLessThanOrEqual(400);
    // The saved rotation and pixel crop produce a separate display copy.
    expect(photoRow.displayFileKey).toMatch(/\/display\.png$/);
    expect(doctorPhoto.displayUrl).toContain('/presigned/');
    const display = storage.objects.get(photoRow.displayFileKey!);
    expect(display).toBeDefined();
    expect(await sharp(display).metadata()).toMatchObject({
      width: 20,
      height: 18,
    });

    const staffBrowser = await login(staff);
    trackPhoto(
      await upload(staffBrowser, patientId, {
        idempotencyKey: randomUUID(),
      }).expect(201),
    );

    const adminBrowser = await login(admin, 'hospital-admin');
    await upload(adminBrowser).expect(403);
    await adminBrowser
      .get(`${API}/patients/${patientId}/photo-logs`)
      .expect(200);
    await adminBrowser
      .get(`${API}/photo-logs/${doctorPhoto.photoLogId}`)
      .expect(200);
    await adminBrowser.get(`${API}/patients/${patientId}/photos`).expect(200);
  });

  it('stores the clinical editor crop as a display copy and keeps the original (FR-SAVE)', async () => {
    const doctorBrowser = await login(doctor);
    const photo = trackPhoto(
      await upload(doctorBrowser, patientId, {
        cropSettings: {
          version: 1,
          rotation: 0,
          crop: { x: 0.25, y: 0, width: 0.5, height: 0.5 },
          aspectRatio: 'free',
        },
        rotationDegrees: '0',
      }).expect(201),
    );
    const row = await prisma.photo.findUniqueOrThrow({
      where: { id: photo.id },
    });
    expect(storage.objects.get(row.originalFileKey)).toEqual(image);
    expect(row.displayFileKey).toMatch(/\/display\.png$/);
    const display = storage.objects.get(row.displayFileKey!);
    expect(await sharp(display).metadata()).toMatchObject({
      width: 16,
      height: 12,
    });
    const thumbnail = storage.objects.get(row.thumbnailFileKey!);
    expect(await sharp(thumbnail).metadata()).toMatchObject({
      width: 16,
      height: 12,
    });

    // Gallery and log details show the edited copy.
    const gallery = body<{
      groups: { photos: { id: string; displayUrl: string }[] }[];
    }>(
      await doctorBrowser
        .get(`${API}/patients/${patientId}/photos`)
        .expect(200),
    );
    const galleryPhoto = gallery.groups
      .flatMap((group) => group.photos)
      .find((item) => item.id === photo.id);
    expect(galleryPhoto?.displayUrl).toContain(
      encodeURIComponent(row.displayFileKey!),
    );

    // Changing the crop later re-renders from the original and drops old files.
    await doctorBrowser
      .patch(`${API}/photos/${photo.id}`)
      .send({ rotationDegrees: 90 })
      .expect(200);
    const rotated = await prisma.photo.findUniqueOrThrow({
      where: { id: photo.id },
    });
    expect(rotated.displayFileKey).not.toBe(row.displayFileKey);
    expect(storage.objects.has(row.displayFileKey!)).toBe(false);
    expect(
      await sharp(storage.objects.get(rotated.displayFileKey!)).metadata(),
    ).toMatchObject({ width: 12, height: 16 });

    // Clearing every edit falls back to the original.
    await doctorBrowser
      .patch(`${API}/photos/${photo.id}`)
      .send({ rotationDegrees: 0, cropSettings: null })
      .expect(200);
    const cleared = await prisma.photo.findUniqueOrThrow({
      where: { id: photo.id },
    });
    expect(cleared.displayFileKey).toBeNull();
    expect(cleared.thumbnailFileKey).toBeTruthy();
    expect(storage.objects.has(rotated.displayFileKey!)).toBe(false);
  });

  it('denies system administrators access to patient photos and logs', async () => {
    const browser = await login(systemAdmin, 'system-admin');
    await upload(browser).expect(403);
    await browser.get(`${API}/patients/${patientId}/photo-logs`).expect(403);
    await browser.get(`${API}/photo-logs/${randomUUID()}`).expect(403);
    await browser.get(`${API}/patients/${patientId}/photos`).expect(403);
  });

  it('requires valid, non-withdrawn consent before capture', async () => {
    const noConsentPatientId = await createPatient();
    const withdrawnPatientId = await createPatient('withdrawn');
    const browser = await login(doctor);

    for (const id of [noConsentPatientId, withdrawnPatientId]) {
      const response = await upload(browser, id).expect(403);
      expect(body<{ code: string }>(response).code).toBe('CONSENT_REQUIRED');
    }
  });

  it('rejects invalid file bytes, files over 25 MB, and digits outside 1-5', async () => {
    const browser = await login(doctor);
    await upload(browser, patientId, {
      file: Buffer.from('not an image'),
      filename: 'photo.jpg',
    }).expect(415);
    await upload(browser, patientId, {
      file: Buffer.alloc(MAX_FILE_BYTES + 1),
      filename: 'large.png',
    }).expect(413);
    await upload(browser, patientId, { digit: '0' }).expect(400);
    await upload(browser, patientId, { digit: '6' }).expect(400);
  });

  it('returns an existing photo for a repeated idempotency key without adding rows', async () => {
    const browser = await login(doctor);
    const idempotencyKey = randomUUID();
    const first = trackPhoto(
      await upload(browser, patientId, { idempotencyKey }).expect(201),
    );
    const before = await prisma.photo.count({
      where: { capturedBy: doctor.id, clientPhotoId: idempotencyKey },
    });
    const secondResponse = await upload(browser, patientId, {
      idempotencyKey,
    }).expect(200);
    expect(body<PhotoResponse>(secondResponse).id).toBe(first.id);
    expect(
      await prisma.photo.count({
        where: { capturedBy: doctor.id, clientPhotoId: idempotencyKey },
      }),
    ).toBe(before);
  });

  it('groups a client session into one log and keeps its earliest captured time', async () => {
    const browser = await login(doctor);
    const clientSessionId = randomUUID();
    const later = trackPhoto(
      await upload(browser, patientId, {
        clientSessionId,
        takenAt: '2026-11-25T12:00:00.000Z',
        startNewLog: 'true',
      }).expect(201),
    );
    const earlier = trackPhoto(
      await upload(browser, patientId, {
        takenAt: '2026-11-25T11:59:00.000Z',
        startNewLog: 'false',
      }).expect(201),
    );
    expect(earlier.photoLogId).toBe(later.photoLogId);
    const sameSession = trackPhoto(
      await upload(browser, patientId, {
        clientSessionId,
        takenAt: '2026-11-25T11:58:00.000Z',
      }).expect(201),
    );
    expect(sameSession.photoLogId).toBe(later.photoLogId);
    const log = await prisma.photoLog.findUniqueOrThrow({
      where: { id: later.photoLogId },
    });
    expect(log.capturedAt.toISOString()).toBe('2026-11-25T11:58:00.000Z');
  });

  it('isolates Hospital A patients, logs, and galleries from Hospital B', async () => {
    const doctorBrowser = await login(doctor);
    const photo = trackPhoto(await upload(doctorBrowser).expect(201));
    const hospitalBBrowser = await login(multi, 'app', hospitalBId);

    await hospitalBBrowser
      .get(`${API}/patients/${patientId}/photo-logs`)
      .expect(404);
    await hospitalBBrowser
      .get(`${API}/photo-logs/${photo.photoLogId}`)
      .expect(404);
    await hospitalBBrowser
      .get(`${API}/patients/${patientId}/photo-logs?cursor=${photo.photoLogId}`)
      .expect(404);
    await hospitalBBrowser
      .get(`${API}/patients/${patientId}/photos`)
      .expect(404);
  });

  it('lists logs and returns log details and gallery URLs without exposing storage keys', async () => {
    const browser = await login(doctor);
    const photo = trackPhoto(
      await upload(browser, patientId, {
        area: 'right_foot',
        digit: '3',
        mode: 'dermoscope',
        clientSessionId: randomUUID(),
        idempotencyKey: randomUUID(),
      }).expect(201),
    );
    const listResponse = await browser
      .get(
        `${API}/patients/${patientId}/photo-logs?area=right_foot&mode=dermoscope`,
      )
      .expect(200);
    const list = body<{
      items: Array<{ id: string; dermoscopePhotoCount: number }>;
      totalLogs: number;
      totalPhotos: number;
    }>(listResponse);
    expect(list.totalLogs).toBeGreaterThanOrEqual(1);
    expect(list.totalPhotos).toBeGreaterThanOrEqual(1);
    expect(list.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: photo.photoLogId,
          dermoscopePhotoCount: 1,
        }),
      ]),
    );

    const detailsResponse = await browser
      .get(`${API}/photo-logs/${photo.photoLogId}`)
      .expect(200);
    const details = body<Record<string, unknown>>(detailsResponse);
    expect(details).toMatchObject({
      id: photo.photoLogId,
      countsByMode: { dermoscope: 1 },
      countsByArea: { right_foot: 1 },
      notes: [],
    });
    expect(
      await prisma.auditLog.count({
        where: {
          itemId: photo.photoLogId,
          itemType: AuditItemType.PHOTO_LOG,
          action: AuditAction.VIEW,
        },
      }),
    ).toBeGreaterThanOrEqual(1);

    const galleryResponse = await browser
      .get(
        `${API}/patients/${patientId}/photos?area=right_foot&digit=3&mode=dermoscope`,
      )
      .expect(200);
    const gallery = body<{
      groups: Array<{
        photoLogId: string;
        photos: Array<Record<string, unknown>>;
      }>;
    }>(galleryResponse);
    const galleryGroup = gallery.groups.find(
      ({ photoLogId }) => photoLogId === photo.photoLogId,
    );
    const galleryPhoto = galleryGroup?.photos.find(
      (entry) => entry.id === photo.id,
    );
    expect(galleryPhoto).toBeDefined();
    expect(typeof galleryPhoto?.originalUrl).toBe('string');
    expect(String(galleryPhoto?.originalUrl)).toContain('/presigned/');
    expect(new URL(String(galleryPhoto?.originalUrl)).host).toBe(
      'object-storage.test',
    );
    expect(typeof galleryPhoto?.thumbnailUrl).toBe('string');
    expect(String(galleryPhoto?.thumbnailUrl)).toContain('/presigned/');
    expect(new URL(String(galleryPhoto?.thumbnailUrl)).host).toBe(
      'object-storage.test',
    );
    const serialized = JSON.stringify({
      photo,
      list,
      details,
      gallery,
    });
    expect(serialized).not.toMatch(
      /originalFileKey|thumbnailFileKey|displayFileKey/i,
    );
    expect(serialized).not.toContain('hospitals/');
  });

  it('writes capture audit rows and rolls back database rows and storage on transaction failure', async () => {
    const browser = await login(doctor);
    const success = trackPhoto(await upload(browser).expect(201));
    expect(
      await prisma.auditLog.count({
        where: {
          itemId: success.id,
          itemType: AuditItemType.PHOTO,
          action: AuditAction.CREATED,
        },
      }),
    ).toBe(1);

    const auditService = app.get(AuditService);
    const failedIdempotencyKey = randomUUID();
    const failedSessionId = randomUUID();
    const storedBeforeFailure = new Set(storage.objects.keys());
    const recordSpy = jest
      .spyOn(auditService, 'record')
      .mockRejectedValue(new Error('simulated audit transaction failure'));

    try {
      await upload(browser, patientId, {
        idempotencyKey: failedIdempotencyKey,
        clientSessionId: failedSessionId,
      }).expect(500);
    } finally {
      recordSpy.mockRestore();
    }
    expect(
      await prisma.photo.count({
        where: { capturedBy: doctor.id, clientPhotoId: failedIdempotencyKey },
      }),
    ).toBe(0);
    expect(
      await prisma.photoLog.count({
        where: {
          patientId,
          capturedBy: doctor.id,
          clientSessionId: failedSessionId,
        },
      }),
    ).toBe(0);
    expect([...storage.objects.keys()].sort()).toEqual(
      [...storedBeforeFailure].sort(),
    );
  });

  it('hides soft-deleted patients and logs as not found', async () => {
    const patient = await createPatient();
    await prisma.patient.update({
      where: { id: patient },
      data: { status: 'deleted', deletedAt: new Date() },
    });
    const browser = await login(doctor);
    await browser.get(`${API}/patients/${patient}/photo-logs`).expect(404);
    await browser.get(`${API}/patients/${patient}/photos`).expect(404);

    const captured = trackPhoto(
      await upload(browser, patientId, {
        area: 'left_foot',
        digit: '4',
        startNewLog: 'true',
        clientSessionId: randomUUID(),
      }).expect(201),
    );
    await prisma.photoLog.update({
      where: { id: captured.photoLogId },
      data: { status: 'deleted', deletedAt: new Date() },
    });
    await browser.get(`${API}/photo-logs/${captured.photoLogId}`).expect(404);
    await browser
      .get(
        `${API}/patients/${patientId}/photo-logs?cursor=${captured.photoLogId}`,
      )
      .expect(404);
    const gallery = body<{
      groups: Array<{ photos: Array<{ id: string }> }>;
    }>(
      await browser
        .get(`${API}/patients/${patientId}/photos?area=left_foot&digit=4`)
        .expect(200),
    );
    expect(
      gallery.groups.flatMap(({ photos }) => photos.map(({ id }) => id)),
    ).not.toContain(captured.id);
  });

  it('creates server-attributed notes, allows clinical edits, and retains earlier versions', async () => {
    const doctorBrowser = await login(doctor);
    const photo = trackPhoto(
      await upload(doctorBrowser, patientId, {
        startNewLog: 'true',
        clientSessionId: randomUUID(),
      }).expect(201),
    );
    const logId = photo.photoLogId;
    const forged = await doctorBrowser
      .post(`${API}/photo-logs/${logId}/notes`)
      .send({
        text: 'Cannot forge me',
        authorId: systemAdmin.id,
        authorRole: 'system_admin',
        createdAt: '2000-01-01T00:00:00.000Z',
      })
      .expect(400);
    expect(forged.body).toBeDefined();

    const createdResponse = await doctorBrowser
      .post(`${API}/photo-logs/${logId}/notes`)
      .send({ text: 'First line\nSecond line', photoId: photo.id })
      .expect(201);
    const note = trackNote(createdResponse);
    expect(note).toMatchObject({
      authorId: doctor.id,
      authorRole: 'doctor',
      currentText: 'First line\nSecond line',
      photoId: photo.id,
    });
    expect(new Date(note.createdAt).getTime()).toBeGreaterThan(
      Date.parse('2026-01-01T00:00:00.000Z'),
    );

    const adminBrowser = await login(admin, 'hospital-admin');
    await adminBrowser
      .post(`${API}/photo-logs/${logId}/notes`)
      .send({ text: 'Admins cannot create notes' })
      .expect(403);

    const staffBrowser = await login(staff);
    await staffBrowser
      .patch(`${API}/notes/${note.id}`)
      .send({ text: 'Edited by another clinical user' })
      .expect(200);
    const versions = body<{
      items: Array<{ text: string; editedBy: { id: string; role: string } }>;
    }>(await staffBrowser.get(`${API}/notes/${note.id}/versions`).expect(200));
    expect(versions.items).toHaveLength(1);
    expect(versions.items[0]).toMatchObject({
      text: 'First line\nSecond line',
      editedBy: { id: staff.id, role: 'hospital_staff' },
    });
    const details = body<{
      notes: Array<{
        id: string;
        text: string;
        author: { id: string; title: string | null };
        role: string;
        editedBy: { id: string; role: string } | null;
        editedAt: string | null;
      }>;
    }>(await staffBrowser.get(`${API}/photo-logs/${logId}`).expect(200));
    const displayedNote = details.notes.find(({ id }) => id === note.id);
    expect(displayedNote).toMatchObject({
      text: 'Edited by another clinical user',
      author: { id: doctor.id },
      role: 'doctor',
      editedBy: { id: staff.id, role: 'hospital_staff' },
    });
    expect(displayedNote?.editedAt).toBeTruthy();

    await staffBrowser.delete(`${API}/notes/${note.id}`).expect(200);
    await doctorBrowser.post(`${API}/notes/${note.id}/restore`).expect(403);
    await adminBrowser.post(`${API}/notes/${note.id}/restore`).expect(201);
  });

  it('edits and restores photos with old/new audit values and soft-deletes whole logs', async () => {
    const doctorBrowser = await login(doctor);
    const photo = trackPhoto(
      await upload(doctorBrowser, patientId, {
        area: 'left_hand',
        digit: '1',
        mode: 'clinical',
        startNewLog: 'true',
        clientSessionId: randomUUID(),
      }).expect(201),
    );
    const adminBrowser = await login(admin, 'hospital-admin');
    const staffBrowser = await login(staff);

    await doctorBrowser
      .patch(`${API}/photos/${photo.id}`)
      .send({ digit: 4, mode: 'dermoscope', rotationDegrees: 90 })
      .expect(200);
    const change = await prisma.auditLog.findFirstOrThrow({
      where: {
        itemId: photo.id,
        itemType: AuditItemType.PHOTO,
        action: AuditAction.UPDATED,
      },
      orderBy: { occurredAt: 'desc' },
      select: { changes: true },
    });
    expect(change.changes).toMatchObject({
      digit: { old: 1, new: 4 },
      mode: { old: 'clinical', new: 'dermoscope' },
      rotationDegrees: { old: 0, new: 90 },
    });
    // Correcting the digit and mode renames the stored file name.
    const renamed = await prisma.photo.findUniqueOrThrow({
      where: { id: photo.id },
      select: { fileName: true },
    });
    expect(photo.fileName).toContain('_LH-D1_Clinical_');
    expect(renamed.fileName).toBe(
      photo.fileName.replace('_LH-D1_Clinical_', '_LH-D4_Dermoscope_'),
    );

    await staffBrowser
      .delete(`${API}/photos/${photo.id}`)
      .send({ reason: 'duplicate' })
      .expect(200);
    await doctorBrowser.post(`${API}/photos/${photo.id}/restore`).expect(403);
    await adminBrowser.post(`${API}/photos/${photo.id}/restore`).expect(201);

    const note = trackNote(
      await doctorBrowser
        .post(`${API}/photo-logs/${photo.photoLogId}/notes`)
        .send({ text: 'Visible before log deletion' })
        .expect(201),
    );
    const deletion = body<{ photosHidden: number; notesHidden: number }>(
      await doctorBrowser
        .delete(`${API}/photo-logs/${photo.photoLogId}`)
        .send({ reason: 'test log' })
        .expect(200),
    );
    expect(deletion).toMatchObject({ photosHidden: 1, notesHidden: 1 });
    await doctorBrowser
      .get(`${API}/photo-logs/${photo.photoLogId}`)
      .expect(404);
    await doctorBrowser.get(`${API}/notes/${note.id}/versions`).expect(404);
    await doctorBrowser
      .get(`${API}/patients/${patientId}/photos?digit=4&mode=dermoscope`)
      .then((response) => {
        const gallery = body<{
          groups: Array<{ photos: Array<{ id: string }> }>;
        }>(response);
        expect(
          gallery.groups.flatMap(({ photos }) => photos.map(({ id }) => id)),
        ).not.toContain(photo.id);
      });

    await doctorBrowser
      .post(`${API}/photo-logs/${photo.photoLogId}/restore`)
      .expect(403);
    await adminBrowser
      .post(`${API}/photo-logs/${photo.photoLogId}/restore`)
      .expect(201);
    const restoredDetails = body<{
      notes: Array<{ id: string }>;
    }>(
      await doctorBrowser
        .get(`${API}/photo-logs/${photo.photoLogId}`)
        .expect(200),
    );
    expect(restoredDetails.notes.map(({ id }) => id)).toContain(note.id);
  });

  it('renames stored photo file names when the patient HN changes', async () => {
    const doctorBrowser = await login(doctor);
    const photo = trackPhoto(
      await upload(doctorBrowser, patientId, {
        startNewLog: 'true',
        clientSessionId: randomUUID(),
      }).expect(201),
    );
    const before = await prisma.patient.findUniqueOrThrow({
      where: { id: patientId },
      select: { patientHn: true, updatedAt: true },
    });
    expect(photo.fileName.startsWith(`${before.patientHn}_`)).toBe(true);
    const newHn = `RN-${randomUUID().slice(0, 6)}`;
    const changed = await doctorBrowser
      .patch(`${API}/patients/${patientId}`)
      .send({
        expectedUpdatedAt: before.updatedAt.toISOString(),
        patientHn: newHn,
      })
      .expect(200);
    try {
      const row = await prisma.photo.findUniqueOrThrow({
        where: { id: photo.id },
        select: { fileName: true },
      });
      expect(row.fileName).toBe(
        `${newHn}${photo.fileName.slice(before.patientHn.length)}`,
      );
      // Downloads use the stored name.
      const gallery = await doctorBrowser
        .get(`${API}/patients/${patientId}/photos`)
        .expect(200);
      expect(JSON.stringify(gallery.body)).toContain(row.fileName);
    } finally {
      await doctorBrowser
        .patch(`${API}/patients/${patientId}`)
        .send({
          expectedUpdatedAt: (changed.body as { updatedAt: string }).updatedAt,
          patientHn: before.patientHn,
        })
        .expect(200);
    }
  });

  it('returns 404 for every cross-hospital photo, log, note, and recently-deleted action', async () => {
    const doctorBrowser = await login(doctor);
    const photo = trackPhoto(
      await upload(doctorBrowser, patientId, {
        startNewLog: 'true',
        clientSessionId: randomUUID(),
      }).expect(201),
    );
    const note = trackNote(
      await doctorBrowser
        .post(`${API}/photo-logs/${photo.photoLogId}/notes`)
        .send({ text: 'Hospital A note' })
        .expect(201),
    );
    const hospitalBDoctor = await login(multi, 'app', hospitalBId);
    const hospitalBAdmin = await login(multi, 'hospital-admin', hospitalBId);

    await hospitalBDoctor
      .patch(`${API}/photos/${photo.id}`)
      .send({ digit: 2 })
      .expect(404);
    await hospitalBDoctor.delete(`${API}/photos/${photo.id}`).expect(404);
    await hospitalBAdmin.post(`${API}/photos/${photo.id}/restore`).expect(404);
    await hospitalBDoctor
      .patch(`${API}/photo-logs/${photo.photoLogId}`)
      .send({ capturedAt: '2026-11-25T10:00:00.000Z' })
      .expect(404);
    await hospitalBDoctor
      .delete(`${API}/photo-logs/${photo.photoLogId}`)
      .expect(404);
    await hospitalBAdmin
      .post(`${API}/photo-logs/${photo.photoLogId}/restore`)
      .expect(404);
    await hospitalBDoctor
      .post(`${API}/photo-logs/${photo.photoLogId}/notes`)
      .send({ text: 'Not here' })
      .expect(404);
    await hospitalBDoctor
      .patch(`${API}/notes/${note.id}`)
      .send({ text: 'Not here' })
      .expect(404);
    await hospitalBDoctor.delete(`${API}/notes/${note.id}`).expect(404);
    await hospitalBAdmin.post(`${API}/notes/${note.id}/restore`).expect(404);
    await hospitalBDoctor.get(`${API}/notes/${note.id}/versions`).expect(404);
    await hospitalBAdmin
      .get(`${API}/patients/${patientId}/recently-deleted`)
      .expect(404);
  });

  it('lists recently deleted logs, photos, and notes for hospital admins', async () => {
    const doctorBrowser = await login(doctor);
    const photo = trackPhoto(
      await upload(doctorBrowser, patientId, {
        startNewLog: 'true',
        clientSessionId: randomUUID(),
      }).expect(201),
    );
    const note = trackNote(
      await doctorBrowser
        .post(`${API}/photo-logs/${photo.photoLogId}/notes`)
        .send({ text: 'To be deleted' })
        .expect(201),
    );
    const adminBrowser = await login(admin, 'hospital-admin');
    await doctorBrowser
      .delete(`${API}/photos/${photo.id}`)
      .send({ reason: 'bad photo' })
      .expect(200);
    await doctorBrowser
      .delete(`${API}/notes/${note.id}`)
      .send({ reason: 'entered in error' })
      .expect(200);
    await doctorBrowser
      .delete(`${API}/photo-logs/${photo.photoLogId}`)
      .send({ reason: 'closed' })
      .expect(200);
    const response = await adminBrowser
      .get(`${API}/patients/${patientId}/recently-deleted`)
      .expect(200);
    const items = body<{
      items: Array<{
        itemType: string;
        id: string;
        deletedAt: string;
        deletedBy: { id: string };
        reason: string | null;
      }>;
    }>(response).items;
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          itemType: 'photo_log',
          id: photo.photoLogId,
          reason: 'closed',
        }),
        expect.objectContaining({
          itemType: 'photo',
          id: photo.id,
          reason: 'bad photo',
        }),
        expect.objectContaining({
          itemType: 'note',
          id: note.id,
          reason: 'entered in error',
        }),
      ]),
    );
    expect(
      items.every(({ deletedAt, deletedBy }) => deletedAt && deletedBy.id),
    ).toBe(true);
    await doctorBrowser
      .get(`${API}/patients/${patientId}/recently-deleted`)
      .expect(403);
  });
});
