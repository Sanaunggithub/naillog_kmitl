import { VersioningType, ValidationPipe } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import yauzl from 'yauzl';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { exportRootName } from '../src/photo-exports/export-file-names';
import { InMemoryStorageFake } from './storage.fake';
import { photoFixture } from './photo-fixture';

const API = '/api/v1';
const PASSWORD = 'PhotoExportsE2e123';
type Browser = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type ExportView = {
  id: string;
  status: 'pending' | 'ready' | 'failed';
  fileName: string;
  patientCount: number | null;
  photoCount: number | null;
  downloadUrl: string | null;
};

function body<T>(response: { body: unknown }): T {
  return response.body as T;
}

async function unzip(buffer: Buffer): Promise<Map<string, Buffer>> {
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

describe('Hospital-admin photo export (BR-02/07/09/16)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let hospitalAId: string;
  let hospitalBId: string;
  let admin: Browser;
  let otherAdmin: Browser;
  let doctor: Browser;
  let adminUser: TestUser;
  let somchai: { id: string; patientHn: string; folder: string };
  let malee: { id: string; patientHn: string; folder: string };
  let otherHospitalPatientId: string;
  let deletedPatientId: string;
  const users: TestUser[] = [];
  const patientIds: string[] = [];
  const photoIds: string[] = [];
  const storage = new InMemoryStorageFake();
  const original: Record<string, string | undefined> = {};
  const unique = randomUUID()
    .replaceAll('-', '')
    .replace(/[0-9]/g, 'a')
    .slice(0, 8);

  beforeAll(async () => {
    for (const [name, value] of Object.entries({
      REPORT_ZIP_MAX_FILES: '5',
      REPORT_ZIP_MAX_BYTES: '1048576',
      REPORT_MAX_CONCURRENCY: '2',
    })) {
      original[name] = process.env[name];
      process.env[name] = value;
    }

    const { AppModule } =
      jest.requireActual<typeof import('../src/app.module')>(
        '../src/app.module',
      );
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(storage)
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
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

    const hospitals = await prisma.hospital.findMany({
      where: { nameEn: { in: ['Naillog Hospital A', 'Naillog Hospital B'] } },
      select: { id: true, nameEn: true },
    });
    const a = hospitals.find(({ nameEn }) => nameEn === 'Naillog Hospital A');
    const b = hospitals.find(({ nameEn }) => nameEn === 'Naillog Hospital B');
    if (!a || !b) throw new Error('Seed TEST_DATABASE_URL before e2e tests');
    hospitalAId = a.id;
    hospitalBId = b.id;

    adminUser = await createUser('admin', 'hospital_admin');
    const otherAdminUser = await createUser('admin2', 'hospital_admin');
    const doctorUser = await createUser('doctor', 'doctor');
    admin = await login(adminUser, 'hospital-admin');
    otherAdmin = await login(otherAdminUser, 'hospital-admin');
    doctor = await login(doctorUser, 'app');

    somchai = await createPatient(hospitalAId, 'Somchai', 'Ruangrit');
    malee = await createPatient(hospitalAId, 'มาลี', 'ใจดี');
    otherHospitalPatientId = (
      await createPatient(hospitalBId, 'Other', 'Hospital')
    ).id;
    deletedPatientId = (
      await createPatient(hospitalAId, 'Deleted', 'Patient', 'deleted')
    ).id;

    // 2026-09-03 10:40 Bangkok: three photos plus a deleted one.
    const visit1 = await createLog(somchai.id, '2026-09-03T03:40:00Z');
    await createPhoto(somchai.id, visit1, 'right_hand', 1, 'dermoscope', 0, {
      display: true,
    });
    await createPhoto(somchai.id, visit1, 'right_hand', 1, 'clinical', 30);
    await createPhoto(somchai.id, visit1, 'left_foot', 1, 'clinical', 60);
    await createPhoto(somchai.id, visit1, 'left_hand', 2, 'clinical', 90, {
      deleted: true,
    });
    // 2026-10-15 09:20 Bangkok.
    const visit2 = await createLog(somchai.id, '2026-10-15T02:20:00Z');
    await createPhoto(somchai.id, visit2, 'right_hand', 1, 'dermoscope', 0);
    // Outside the main date range.
    const visit3 = await createLog(somchai.id, '2026-11-20T02:00:00Z');
    await createPhoto(somchai.id, visit3, 'right_hand', 1, 'clinical', 0);
    const visit4 = await createLog(malee.id, '2026-09-05T01:00:00Z');
    await createPhoto(malee.id, visit4, 'right_foot', 3, 'clinical', 0);
  });

  afterAll(async () => {
    if (prisma) {
      const userIds = users.map(({ id }) => id);
      await prisma.photo.updateMany({
        where: { id: { in: photoIds }, deletedAt: null },
        data: {
          status: 'deleted',
          deletedAt: new Date(),
          deletedBy: adminUser.id,
          deletionReason: 'Photo export E2E cleanup',
        },
      });
      await prisma.patient.updateMany({
        where: { id: { in: patientIds }, status: 'active' },
        data: {
          status: 'deleted',
          deletedAt: new Date(),
          deletedBy: adminUser.id,
          deletionReason: 'Photo export E2E cleanup',
        },
      });
      await prisma.userSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.loginAttempt.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.updateMany({
        where: { id: { in: userIds } },
        data: { status: 'disabled' },
      });
    }
    await app?.close();
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  async function createUser(label: string, role: string): Promise<TestUser> {
    const id = randomUUID();
    const email = `photo-export-${label}-${id}@naillog.test`;
    const user = await prisma.user.create({
      data: {
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        firstName: `Export${label}`,
        lastName: 'Tester',
        timeZone: 'Asia/Bangkok',
      },
      select: { id: true },
    });
    users.push({ id: user.id, email });
    const address = await prisma.userEmailAddress.create({
      data: { userId: user.id, email, verifiedAt: new Date() },
      select: { id: true },
    });
    const membership = await prisma.hospitalMembership.create({
      data: {
        userId: user.id,
        hospitalId: hospitalAId,
        emailAddressId: address.id,
      },
      select: { id: true },
    });
    await prisma.membershipRole.create({
      data: { membershipId: membership.id, role, grantedBy: user.id },
    });
    return { id: user.id, email };
  }

  async function login(
    user: TestUser,
    route: 'app' | 'hospital-admin',
  ): Promise<Browser> {
    const browser = request.agent(app.getHttpServer());
    await browser
      .post(`${API}/auth/${route}/login`)
      .send({ identifier: user.email, password: PASSWORD })
      .expect(200);
    return browser;
  }

  async function createPatient(
    hospitalId: string,
    firstName: string,
    lastName: string,
    status = 'active',
  ) {
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientHn: `PX-${randomUUID().slice(0, 12)}`,
        firstName: `${firstName}${unique}`,
        lastName: `${lastName}${unique}`,
        createdBy: users[0].id,
        createdByRole: 'hospital_admin',
        ...(status === 'deleted'
          ? {
              status,
              deletedAt: new Date(),
              deletedBy: users[0].id,
              deletionReason: 'Photo export fixture',
            }
          : {}),
      },
      select: { id: true, patientHn: true },
    });
    patientIds.push(patient.id);
    return {
      ...patient,
      folder: `${patient.patientHn}_${lastName}${unique}_${firstName}${unique}`,
    };
  }

  async function createLog(patientId: string, capturedAt: string) {
    const log = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalAId,
        patientId,
        capturedAt: new Date(capturedAt),
        capturedBy: users[0].id,
        capturedByRole: 'doctor',
      },
      select: { id: true, capturedAt: true },
    });
    return log;
  }

  async function createPhoto(
    patientId: string,
    log: { id: string; capturedAt: Date },
    area: string,
    digit: number,
    mode: string,
    offsetSeconds: number,
    options: { display?: boolean; deleted?: boolean } = {},
  ) {
    const id = randomUUID();
    const originalFileKey = `export-fixture/${id}/original.jpg`;
    const displayFileKey = options.display
      ? `export-fixture/${id}/display-v2.png`
      : null;
    await storage.putObject(originalFileKey, Buffer.from(`original-${id}`));
    if (displayFileKey) {
      await storage.putObject(displayFileKey, Buffer.from(`edited-${id}`));
    }
    await prisma.photo.create({
      data: await photoFixture(prisma, {
        id,
        hospitalId: hospitalAId,
        patientId,
        photoLogId: log.id,
        area,
        digit,
        mode,
        takenAt: new Date(log.capturedAt.getTime() + offsetSeconds * 1000),
        source: 'camera',
        capturedBy: users[0].id,
        capturedByRole: 'doctor',
        originalFileKey,
        displayFileKey,
        contentType: 'image/jpeg',
        ...(options.deleted
          ? {
              status: 'deleted',
              deletedAt: new Date(),
              deletedBy: users[0].id,
              deletionReason: 'Photo export fixture',
            }
          : {}),
      }),
    });
    photoIds.push(id);
    return id;
  }

  async function waitUntilDone(
    browser: Browser,
    id: string,
  ): Promise<ExportView> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const response = await browser
        .get(`${API}/hospital-admin/photo-exports/${id}`)
        .expect(200);
      const view = body<ExportView>(response);
      if (view.status !== 'pending') return view;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('Export did not finish');
  }

  function zipFor(id: string): Promise<Map<string, Buffer>> {
    const key = `h/${hospitalAId}/u/${adminUser.id}/${id}.zip`;
    const object = storage.exports.get(key);
    if (!object) throw new Error(`Missing export object ${key}`);
    return unzip(object.contents);
  }

  it('zips renamed photos per patient and photo log, with a manifest and audit entries', async () => {
    const response = await admin
      .post(`${API}/hospital-admin/photo-exports`)
      .send({
        patientIds: [somchai.id, malee.id],
        from: '2026-09-01',
        to: '2026-10-31',
      })
      .expect(202);
    const created = body<ExportView>(response);
    expect(created).toMatchObject({ patientCount: 2, photoCount: 5 });

    const done = await waitUntilDone(admin, created.id);
    const root = exportRootName(new Date());
    expect(done.status).toBe('ready');
    expect(done.fileName).toBe(`${root}.zip`);
    expect(done.downloadUrl).toContain(encodeURIComponent(`${root}.zip`));

    const entries = await zipFor(created.id);
    const hn = somchai.patientHn;
    expect([...entries.keys()].sort()).toEqual(
      [
        `${root}/${somchai.folder}/2026-09-03_1040/${hn}_2026-09-03_RH-D1_DERM_001.jpg`,
        `${root}/${somchai.folder}/2026-09-03_1040/${hn}_2026-09-03_RH-D1_CLIN_001.jpg`,
        `${root}/${somchai.folder}/2026-09-03_1040/${hn}_2026-09-03_LF-D1_CLIN_001.jpg`,
        `${root}/${somchai.folder}/2026-10-15_0920/${hn}_2026-10-15_RH-D1_DERM_001.jpg`,
        `${root}/${malee.folder}/2026-09-05_0800/${malee.patientHn}_2026-09-05_RF-D3_CLIN_001.jpg`,
        `${root}/manifest.csv`,
      ].sort(),
    );
    const derm = entries.get(
      `${root}/${somchai.folder}/2026-09-03_1040/${hn}_2026-09-03_RH-D1_DERM_001.jpg`,
    );
    expect(derm?.toString()).toMatch(/^original-/);
    const manifest = entries.get(`${root}/manifest.csv`)?.toString() ?? '';
    expect(manifest.split('\r\n').filter(Boolean)).toHaveLength(6);
    expect(manifest).toContain(`มาลี${unique}`);

    // BR-09: one EXPORT entry per patient, with that patient's photo ids.
    const audits = await prisma.auditLog.findMany({
      where: {
        action: 'EXPORT',
        patientId: { in: [somchai.id, malee.id] },
        changes: { path: ['exportId'], equals: created.id },
      },
      select: { patientId: true, changes: true, hospitalId: true },
    });
    expect(audits).toHaveLength(2);
    const somchaiAudit = audits.find(
      ({ patientId }) => patientId === somchai.id,
    );
    expect(somchaiAudit?.hospitalId).toBe(hospitalAId);
    expect(somchaiAudit?.changes).toMatchObject({
      kind: 'photo_export',
      photoCount: 4,
      from: '2026-09-01',
      to: '2026-10-31',
    });
    expect(
      (somchaiAudit?.changes as { photoIds: string[] }).photoIds,
    ).toHaveLength(4);
  });

  it('applies area, digit and mode filters and exports the edited copy', async () => {
    const response = await admin
      .post(`${API}/hospital-admin/photo-exports`)
      .send({
        patientIds: [somchai.id],
        from: '2026-09-03',
        to: '2026-09-03',
        areas: ['right_hand'],
        digits: [1],
        modes: ['dermoscope'],
        version: 'edited',
      })
      .expect(202);
    const created = body<ExportView>(response);
    expect((await waitUntilDone(admin, created.id)).status).toBe('ready');
    const entries = await zipFor(created.id);
    const files = [...entries.entries()].filter(
      ([name]) => !name.endsWith('manifest.csv'),
    );
    expect(files).toHaveLength(1);
    const [name, contents] = files[0];
    expect(name).toMatch(/_2026-09-03_RH-D1_DERM_001\.png$/);
    expect(contents.toString()).toMatch(/^edited-/);
  });

  it('rejects empty and oversized selections', async () => {
    const empty = await admin
      .post(`${API}/hospital-admin/photo-exports`)
      .send({ patientIds: [somchai.id], from: '2025-01-01', to: '2025-01-31' })
      .expect(422);
    expect(body<{ code: string }>(empty).code).toBe('NO_PHOTOS');

    const large = await admin
      .post(`${API}/hospital-admin/photo-exports`)
      .send({
        patientIds: [somchai.id, malee.id],
        from: '2026-09-01',
        to: '2026-11-30',
      })
      .expect(422);
    expect(body<{ code: string }>(large).code).toBe('EXPORT_TOO_LARGE');
  });

  it('validates dates', async () => {
    for (const range of [
      { from: '2026-10-01', to: '2026-09-01' },
      { from: '2026-02-30', to: '2026-03-01' },
      { from: '01/09/2026', to: '2026-09-30' },
    ]) {
      await admin
        .post(`${API}/hospital-admin/photo-exports`)
        .send({ patientIds: [somchai.id], ...range })
        .expect(400);
    }
  });

  it('keeps other hospitals, deleted patients and other users out (BR-02/07)', async () => {
    const before = await prisma.auditLog.count({ where: { action: 'EXPORT' } });
    for (const patientId of [otherHospitalPatientId, deletedPatientId]) {
      await admin
        .post(`${API}/hospital-admin/photo-exports`)
        .send({
          patientIds: [somchai.id, patientId],
          from: '2026-09-01',
          to: '2026-10-31',
        })
        .expect(404);
    }
    expect(await prisma.auditLog.count({ where: { action: 'EXPORT' } })).toBe(
      before,
    );

    await doctor
      .post(`${API}/hospital-admin/photo-exports`)
      .send({ patientIds: [somchai.id], from: '2026-09-01', to: '2026-10-31' })
      .expect(403);

    const response = await admin
      .post(`${API}/hospital-admin/photo-exports`)
      .send({ patientIds: [malee.id], from: '2026-09-01', to: '2026-09-30' })
      .expect(202);
    const created = body<ExportView>(response);
    await waitUntilDone(admin, created.id);
    await otherAdmin
      .get(`${API}/hospital-admin/photo-exports/${created.id}`)
      .expect(404);
    await admin
      .get(`${API}/hospital-admin/photo-exports/${randomUUID()}`)
      .expect(404);
  });
});
