import { VersioningType, ValidationPipe } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { AppModule } from '../src/app.module';
import { AuditService } from '../src/audit/audit.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const PASSWORD = 'PatientProfileE2e123';
const MAX_FILE_BYTES = 25 * 1024 * 1024;
type Browser = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type Patient = { id: string; patientHn: string; firstName: string };

function body<T>(response: { body: unknown }): T {
  return response.body as T;
}

describe('Patient profile photos, diagnosis and recently viewed patients', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let audit: AuditService;
  let hospitalAId: string;
  let hospitalBId: string;
  let doctor: TestUser;
  let hospitalStaff: TestUser;
  let hospitalAdmin: TestUser;
  let systemAdmin: TestUser;
  let doctorBrowser: Browser;
  let hospitalStaffBrowser: Browser;
  let hospitalAdminBrowser: Browser;
  let systemAdminBrowser: Browser;
  let png: Buffer;
  const storage = new InMemoryStorageFake();
  const users: TestUser[] = [];
  const patientIds: string[] = [];

  beforeAll(async () => {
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
    hospitalAId =
      hospitals.find(({ nameEn }) => nameEn === 'Naillog Hospital A')?.id ?? '';
    hospitalBId =
      hospitals.find(({ nameEn }) => nameEn === 'Naillog Hospital B')?.id ?? '';
    if (!hospitalAId || !hospitalBId) {
      throw new Error('Seed TEST_DATABASE_URL before e2e tests');
    }

    doctor = await createUser('doctor', [
      { hospitalId: hospitalAId, role: 'doctor' },
      { hospitalId: hospitalBId, role: 'doctor' },
    ]);
    hospitalStaff = await createUser('staff', [
      { hospitalId: hospitalAId, role: 'hospital_staff' },
    ]);
    hospitalAdmin = await createUser('admin', [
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

    doctorBrowser = await login(doctor, 'app', hospitalAId);
    hospitalStaffBrowser = await login(hospitalStaff, 'app', hospitalAId);
    hospitalAdminBrowser = await login(
      hospitalAdmin,
      'hospital-admin',
      hospitalAId,
    );
    systemAdminBrowser = await login(systemAdmin, 'system-admin');
    png = await sharp({
      create: {
        width: 800,
        height: 600,
        channels: 3,
        background: { r: 80, g: 120, b: 180 },
      },
    })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    if (prisma) {
      if (patientIds.length) {
        const ids = { in: patientIds };
        const diagnoses = await prisma.patientDiagnosisHistory.findMany({
          where: { patientId: ids },
          select: { id: true },
        });
        if (diagnoses.length) {
          await prisma.patientDiagnosisHistoryVersion.deleteMany({
            where: { diagnosisRecordId: { in: diagnoses.map(({ id }) => id) } },
          });
        }
        await prisma.userHiddenPatient.deleteMany({
          where: { patientId: ids },
        });
        await prisma.userTagAssignment.deleteMany({
          where: { patientId: ids },
        });
        await prisma.patientPhoto.deleteMany({ where: { patientId: ids } });
        await prisma.patientDiagnosisHistory.deleteMany({
          where: { patientId: ids },
        });
        await prisma.patient.deleteMany({ where: { id: ids } });
      }

      const userIds = users.map(({ id }) => id);
      if (userIds.length) {
        await prisma.userSession.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.loginAttempt.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.userHospitalPreference.deleteMany({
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
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    }
    storage.objects.clear();
    await app?.close();
  });

  async function createUser(
    label: string,
    roles: Array<{ hospitalId: string; role: string }>,
  ): Promise<TestUser> {
    const email = `patient-profile-${label}-${randomUUID()}@naillog.test`;
    const user = await prisma.user.create({
      data: {
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        firstName: `Profile${label}`,
        lastName: `Tester${label}`,
        timeZone: 'Asia/Bangkok',
      },
      select: { id: true },
    });
    const userInfo = { id: user.id, email };
    users.push(userInfo);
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
        data: {
          membershipId: membership.id,
          role,
          grantedBy: user.id,
        },
      });
    }
    return userInfo;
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

  async function createPatient(
    hospitalId = hospitalAId,
    name = `Profile${randomUUID().replaceAll('-', '').slice(0, 10)}`,
  ): Promise<Patient> {
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientHn: `PRO-${randomUUID().slice(0, 8)}`,
        firstName: name,
        lastName: 'Patient',
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
      select: { id: true, patientHn: true, firstName: true },
    });
    patientIds.push(patient.id);
    return patient;
  }

  function upload(
    patientId: string,
    file = png,
    filename = 'profile.png',
    contentType = 'image/png',
  ) {
    return doctorBrowser
      .post(`${API}/patients/${patientId}/photo`)
      .attach('file', file, {
        filename,
        contentType,
      });
  }

  it('stores/replaces profile photos, signs thumbnails, and rolls storage back on transaction failure', async () => {
    const patient = await createPatient();
    const firstResponse = await upload(
      patient.id,
      png,
      'spoofed.jpg',
      'image/jpeg',
    ).expect(201);
    const first = body<{
      id: string;
      fileSizeBytes: string;
      thumbnailUrl: string | null;
    }>(firstResponse);
    expect(first.thumbnailUrl).not.toBeNull();
    expect(new URL(first.thumbnailUrl!).host).toBe('object-storage.test');
    const second = body<{ id: string }>(await upload(patient.id).expect(201));

    const photos = await prisma.patientPhoto.findMany({
      where: { patientId: patient.id },
      orderBy: { uploadedAt: 'asc' },
    });
    expect(photos).toHaveLength(2);
    expect(photos.map(({ isCurrent }) => isCurrent)).toEqual([false, true]);
    expect(photos[0].id).toBe(first.id);
    expect(photos[1].id).toBe(second.id);
    expect(photos[0].widthPixels).toBe(800);
    expect(photos[0].heightPixels).toBe(600);
    expect(photos[0].contentType).toBe('image/png');
    expect(photos[0].uploadedBy).toBe(doctor.id);
    expect(photos[0].fileKey).toBe(
      `hospitals/${hospitalAId}/patients/${patient.id}/profile/${first.id}.png`,
    );
    expect(photos[0].fileSizeBytes?.toString()).toBe(first.fileSizeBytes);
    expect(JSON.stringify(firstResponse.body)).not.toContain(photos[0].fileKey);
    const thumbnailKey = photos[1].fileKey.replace(
      /\.[^.]+$/,
      '.thumbnail.jpg',
    );
    const thumbnail = storage.objects.get(thumbnailKey);
    expect(thumbnail).toBeDefined();
    const thumbnailMetadata = await sharp(thumbnail).metadata();
    expect(thumbnailMetadata.width).toBeLessThanOrEqual(400);
    expect(thumbnailMetadata.height).toBeLessThanOrEqual(400);

    const historyResponse = await doctorBrowser
      .get(`${API}/patients/${patient.id}/photo/history`)
      .expect(200);
    const history = body<
      Array<{
        id: string;
        isCurrent: boolean;
        thumbnailUrl: string | null;
      }>
    >(historyResponse);
    expect(history.map(({ id }) => id)).toEqual([second.id, first.id]);
    expect(history.map(({ isCurrent }) => isCurrent)).toEqual([true, false]);
    const thumbnailUrl = history[0].thumbnailUrl;
    expect(thumbnailUrl).toBeTruthy();
    if (!thumbnailUrl) throw new Error('Expected a thumbnail URL');
    expect(new URL(thumbnailUrl).host).toBe('object-storage.test');
    expect(JSON.stringify(historyResponse.body)).not.toContain(
      photos[0].fileKey,
    );

    const photoLookupSpy = jest.spyOn(prisma.patientPhoto, 'findMany');
    const listResponse = await doctorBrowser.get(`${API}/patients`).expect(200);
    expect(photoLookupSpy).toHaveBeenCalledTimes(1);
    photoLookupSpy.mockRestore();
    const listed = body<{
      items: Array<{ id: string; photoUrl: string | null }>;
    }>(listResponse).items.find(({ id }) => id === patient.id);
    expect(listed?.photoUrl).toContain('/presigned/');
    expect(new URL(listed?.photoUrl ?? '').host).toBe('object-storage.test');
    const detailResponse = await doctorBrowser
      .get(`${API}/patients/${patient.id}`)
      .expect(200);
    expect(
      body<{ photoUrl: string | null }>(detailResponse).photoUrl,
    ).toContain('/presigned/');
    expect(
      new URL(body<{ photoUrl: string }>(detailResponse).photoUrl).host,
    ).toBe('object-storage.test');
    expect(JSON.stringify(listResponse.body)).not.toContain(photos[0].fileKey);
    expect(JSON.stringify(detailResponse.body)).not.toContain(
      photos[0].fileKey,
    );

    const objectCount = storage.objects.size;
    const auditSpy = jest
      .spyOn(audit, 'record')
      .mockRejectedValueOnce(new Error('simulated transaction audit failure'));
    await upload(patient.id).expect(500);
    auditSpy.mockRestore();
    expect(storage.objects.size).toBe(objectCount);

    await doctorBrowser
      .delete(`${API}/patients/${patient.id}/photo`)
      .expect(200);
    const afterDelete = await prisma.patientPhoto.findMany({
      where: { patientId: patient.id },
      orderBy: { uploadedAt: 'asc' },
    });
    expect(afterDelete.map(({ isCurrent }) => isCurrent)).toEqual([
      false,
      false,
    ]);
    expect(afterDelete[1].deletedAt).not.toBeNull();
    expect(afterDelete[1].deletedBy).toBe(doctor.id);
    const visibleHistory = body<Array<{ id: string }>>(
      await doctorBrowser
        .get(`${API}/patients/${patient.id}/photo/history`)
        .expect(200),
    );
    expect(visibleHistory.map(({ id }) => id)).toEqual([first.id]);
    expect(visibleHistory[0]).toHaveProperty('thumbnailUrl');
    expect(
      new URL(
        body<Array<{ thumbnailUrl: string }>>(
          await doctorBrowser
            .get(`${API}/patients/${patient.id}/photo/history`)
            .expect(200),
        )[0].thumbnailUrl,
      ).host,
    ).toBe('object-storage.test');
    expect(visibleHistory[0]).not.toHaveProperty('fileKey');
  });

  it('rejects missing, byte-mismatched, and oversized uploads and scopes photos by hospital', async () => {
    const patient = await createPatient();
    await doctorBrowser.post(`${API}/patients/${patient.id}/photo`).expect(400);
    await doctorBrowser
      .post(`${API}/patients/${patient.id}/photo`)
      .attach('file', Buffer.from('not an image'), {
        filename: 'looks-like.png',
        contentType: 'image/png',
      })
      .expect(415);
    await doctorBrowser
      .post(`${API}/patients/${patient.id}/photo`)
      .attach('file', Buffer.alloc(MAX_FILE_BYTES + 1), {
        filename: 'oversized.png',
        contentType: 'image/png',
      })
      .expect(413);

    const heicPatient = await createPatient();
    const heicBytes = Buffer.alloc(24);
    heicBytes.write('ftyp', 4, 'ascii');
    heicBytes.write('heic', 8, 'ascii');
    await upload(
      heicPatient.id,
      heicBytes,
      'profile.heic',
      'image/heic',
    ).expect(201);
    const heicPhoto = await prisma.patientPhoto.findFirstOrThrow({
      where: { patientId: heicPatient.id },
    });
    expect(heicPhoto.contentType).toBe('image/heic');
    expect(heicPhoto.widthPixels).toBeNull();
    expect(heicPhoto.heightPixels).toBeNull();
    expect(storage.objects.has(heicPhoto.fileKey)).toBe(true);
    expect(
      storage.objects.has(
        heicPhoto.fileKey.replace(/\.[^.]+$/, '.thumbnail.jpg'),
      ),
    ).toBe(false);

    const otherHospitalPatient = await createPatient(hospitalBId);
    const deletedPatient = await createPatient();
    await hospitalAdminBrowser
      .delete(`${API}/patients/${deletedPatient.id}`)
      .send({ reason: 'E2E soft delete' })
      .expect(200);
    const crossHospital = await doctorBrowser
      .get(`${API}/patients/${otherHospitalPatient.id}`)
      .expect(404);
    const deleted = await doctorBrowser
      .get(`${API}/patients/${deletedPatient.id}`)
      .expect(404);
    expect(body<{ message: string }>(crossHospital).message).toBe(
      body<{ message: string }>(deleted).message,
    );
    await systemAdminBrowser.get(`${API}/patients/${patient.id}`).expect(403);
  });

  it('sets, changes, clears and returns diagnosis history without duplicate rows', async () => {
    const patient = await createPatient();
    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: '  Initial diagnosis  ' })
      .expect(200);
    let rows = await prisma.patientDiagnosisHistory.findMany({
      where: { patientId: patient.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].diagnosisLabel).toBe('Initial diagnosis');
    expect(rows[0].createdBy).toBe(doctor.id);
    expect(rows[0].createdByRole).toBe('doctor');
    expect(rows[0].endedAt).toBeNull();

    const detail = await doctorBrowser
      .get(`${API}/patients/${patient.id}`)
      .expect(200);
    expect(body<{ diagnosisLabel: string }>(detail).diagnosisLabel).toBe(
      'Initial diagnosis',
    );
    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: 'Initial diagnosis' })
      .expect(200);
    expect(
      await prisma.patientDiagnosisHistory.count({
        where: { patientId: patient.id },
      }),
    ).toBe(1);

    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: 'Changed diagnosis' })
      .expect(200);
    rows = await prisma.patientDiagnosisHistory.findMany({
      where: { patientId: patient.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].endedAt).not.toBeNull();
    expect(rows[0].supersededBy).toBe(rows[1].id);
    expect(rows[1].diagnosisLabel).toBe('Changed diagnosis');
    const history = body<Array<{ label: string; role: string }>>(
      await doctorBrowser
        .get(`${API}/patients/${patient.id}/diagnosis/history`)
        .expect(200),
    );
    expect(history.map(({ label }) => label)).toEqual([
      'Changed diagnosis',
      'Initial diagnosis',
    ]);
    expect(history[0].role).toBe('doctor');
    expect(history[0]).toHaveProperty('createdBy.name');

    await doctorBrowser
      .delete(`${API}/patients/${patient.id}/diagnosis`)
      .expect(200);
    rows = await prisma.patientDiagnosisHistory.findMany({
      where: { patientId: patient.id },
    });
    expect(rows.every(({ endedAt }) => endedAt !== null)).toBe(true);
    expect(rows.find(({ id }) => id === rows[1].id)?.supersededBy).toBeNull();
    const afterClear = await doctorBrowser
      .get(`${API}/patients/${patient.id}`)
      .expect(200);
    expect(
      body<{ diagnosisLabel: string | null }>(afterClear).diagnosisLabel,
    ).toBeNull();
    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: '   ' })
      .expect(400);

    const auditEntries = await prisma.auditLog.findMany({
      where: {
        patientId: patient.id,
        userId: doctor.id,
        itemType: 'patient',
        action: 'UPDATED',
      },
      select: { changes: true },
    });
    expect(auditEntries).toHaveLength(3);
    expect(auditEntries.every(({ changes }) => changes !== null)).toBe(true);
  });

  it('edits old and active diagnosis records with immutable version history and optimistic concurrency', async () => {
    await prisma.user.update({
      where: { id: doctor.id },
      data: { title: 'Dr.' },
    });
    const patient = await createPatient();
    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: 'Original label' })
      .expect(200);
    const original = await prisma.patientDiagnosisHistory.findFirstOrThrow({
      where: { patientId: patient.id, endedAt: null },
    });

    const firstEdit = body<{
      id: string;
      label: string;
      version: number;
      changed: boolean;
    }>(
      await doctorBrowser
        .patch(`${API}/patients/${patient.id}/diagnoses/${original.id}`)
        .send({ label: 'Edited active label', expectedVersion: 1 })
        .expect(200),
    );
    expect(firstEdit).toMatchObject({
      id: original.id,
      label: 'Edited active label',
      version: 2,
      changed: true,
    });
    const persistedOriginal =
      await prisma.patientDiagnosisHistory.findUniqueOrThrow({
        where: { id: original.id },
      });
    expect(persistedOriginal).toMatchObject({
      diagnosisLabel: 'Original label',
      createdBy: doctor.id,
      createdAt: original.createdAt,
    });
    expect(
      body<{ diagnosisLabel: string }>(
        await doctorBrowser.get(`${API}/patients/${patient.id}`).expect(200),
      ).diagnosisLabel,
    ).toBe('Edited active label');
    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: 'Edited active label' })
      .expect(200, { label: 'Edited active label', changed: false });
    expect(
      await prisma.patientDiagnosisHistory.count({
        where: { patientId: patient.id },
      }),
    ).toBe(1);

    const noOpCount = await prisma.patientDiagnosisHistoryVersion.count({
      where: { diagnosisRecordId: original.id },
    });
    const noOpAuditCount = await prisma.auditLog.count({
      where: { patientId: patient.id, action: 'UPDATED' },
    });
    const noOp = body<{ changed: boolean }>(
      await doctorBrowser
        .patch(`${API}/patients/${patient.id}/diagnoses/${original.id}`)
        .send({ label: 'Edited active label', expectedVersion: 2 })
        .expect(200),
    );
    expect(noOp).toEqual({ changed: false });
    expect(
      await prisma.patientDiagnosisHistoryVersion.count({
        where: { diagnosisRecordId: original.id },
      }),
    ).toBe(noOpCount);
    expect(
      await prisma.auditLog.count({
        where: { patientId: patient.id, action: 'UPDATED' },
      }),
    ).toBe(noOpAuditCount);

    const stale = body<{
      code: string;
      current: { id: string; label: string; version: number };
    }>(
      await doctorBrowser
        .patch(`${API}/patients/${patient.id}/diagnoses/${original.id}`)
        .send({ label: 'Stale label', expectedVersion: 1 })
        .expect(409),
    );
    expect(stale).toMatchObject({
      code: 'STALE',
      current: {
        id: original.id,
        label: 'Edited active label',
        version: 2,
      },
    });

    await doctorBrowser
      .patch(`${API}/patients/${patient.id}/diagnoses/${original.id}`)
      .send({ label: '   ', expectedVersion: 2 })
      .expect(400);
    await doctorBrowser
      .patch(`${API}/patients/${patient.id}/diagnoses/${original.id}`)
      .send({ label: 'x'.repeat(101), expectedVersion: 2 })
      .expect(400);
    await doctorBrowser
      .patch(`${API}/patients/${patient.id}/diagnoses/${original.id}`)
      .send({ label: 'Missing version' })
      .expect(400);

    const viewsBeforeVersions = await prisma.auditLog.count({
      where: { patientId: patient.id, action: 'VIEW' },
    });
    const versions = body<
      Array<{
        version: number;
        label: string;
        author: { name: string; title: string | null };
        role: string;
        createdAt: string;
      }>
    >(
      await doctorBrowser
        .get(`${API}/patients/${patient.id}/diagnoses/${original.id}/versions`)
        .expect(200),
    );
    expect(versions.map(({ version }) => version)).toEqual([1, 2]);
    const originalAuthor = await prisma.user.findUniqueOrThrow({
      where: { id: doctor.id },
      select: { firstName: true, lastName: true },
    });
    expect(versions[0]).toMatchObject({
      label: 'Original label',
      author: {
        name: `${originalAuthor.firstName} ${originalAuthor.lastName}`,
        title: 'Dr.',
      },
      role: 'doctor',
      createdAt: original.createdAt.toISOString(),
    });
    expect(versions[1]).toMatchObject({
      label: 'Edited active label',
      author: { title: 'Dr.' },
      role: 'doctor',
    });
    expect(
      await prisma.auditLog.count({
        where: { patientId: patient.id, action: 'VIEW' },
      }),
    ).toBe(viewsBeforeVersions);

    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: 'New active label' })
      .expect(200);
    await doctorBrowser
      .patch(`${API}/patients/${patient.id}/diagnoses/${original.id}`)
      .send({ label: 'Edited past label', expectedVersion: 2 })
      .expect(200);
    expect(
      body<{ diagnosisLabel: string }>(
        await doctorBrowser.get(`${API}/patients/${patient.id}`).expect(200),
      ).diagnosisLabel,
    ).toBe('New active label');

    const history = body<
      Array<{
        id: string;
        label: string;
        createdBy: { title: string | null };
        editedBy: { name: string; title: string | null; role: string } | null;
        editedAt: string | null;
        version: number;
      }>
    >(
      await doctorBrowser
        .get(`${API}/patients/${patient.id}/diagnosis/history`)
        .expect(200),
    );
    const editedPast = history.find(({ id }) => id === original.id);
    expect(editedPast).toMatchObject({
      label: 'Edited past label',
      createdBy: { title: 'Dr.' },
      editedBy: { title: 'Dr.', role: 'doctor' },
      version: 3,
    });
    expect(editedPast?.editedAt).toBeTruthy();

    const auditHistory = body<{
      items: Array<{
        itemId: string;
        action: string;
        changes: Record<string, { old: unknown; new: unknown }>;
      }>;
    }>(
      await doctorBrowser
        .get(`${API}/patients/${patient.id}/history`)
        .expect(200),
    );
    const diagnosisEdit = auditHistory.items.find(
      ({ itemId, action }) => itemId === original.id && action === 'UPDATED',
    );
    expect(diagnosisEdit?.changes).toMatchObject({
      diagnosisRecordId: { old: null, new: original.id },
      diagnosisLabel: { old: 'Original label', new: 'Edited active label' },
    });
    const auditRow = await prisma.auditLog.findFirstOrThrow({
      where: {
        hospitalId: hospitalAId,
        patientId: patient.id,
        itemId: original.id,
        action: 'UPDATED',
      },
      orderBy: { occurredAt: 'asc' },
    });
    expect(auditRow).toMatchObject({
      userId: doctor.id,
      roleAtTime: 'doctor',
      hospitalId: hospitalAId,
    });
    expect(auditRow.occurredAt).toBeInstanceOf(Date);
  });

  it('allows clinical roles to edit diagnosis records and returns 404 across hospitals or deleted patients', async () => {
    const patient = await createPatient();
    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: 'Role test label' })
      .expect(200);
    const record = await prisma.patientDiagnosisHistory.findFirstOrThrow({
      where: { patientId: patient.id, endedAt: null },
      select: { id: true },
    });

    await hospitalAdminBrowser
      .patch(`${API}/patients/${patient.id}/diagnoses/${record.id}`)
      .send({ label: 'Admin edit', expectedVersion: 1 })
      .expect(200);
    await hospitalStaffBrowser
      .patch(`${API}/patients/${patient.id}/diagnoses/${record.id}`)
      .send({ label: 'Staff edit', expectedVersion: 2 })
      .expect(200);
    await systemAdminBrowser
      .patch(`${API}/patients/${patient.id}/diagnoses/${record.id}`)
      .send({ label: 'Forbidden edit', expectedVersion: 3 })
      .expect(403);

    const otherHospitalPatient = await createPatient(hospitalBId);
    const otherHospitalRecord = await prisma.patientDiagnosisHistory.create({
      data: {
        hospitalId: hospitalBId,
        patientId: otherHospitalPatient.id,
        diagnosisLabel: 'Other hospital label',
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
      select: { id: true },
    });
    await doctorBrowser
      .patch(
        `${API}/patients/${otherHospitalPatient.id}/diagnoses/${otherHospitalRecord.id}`,
      )
      .send({ label: 'Cross hospital edit', expectedVersion: 1 })
      .expect(404);
    await doctorBrowser
      .get(
        `${API}/patients/${otherHospitalPatient.id}/diagnoses/${otherHospitalRecord.id}/versions`,
      )
      .expect(404);
    const missingRecordId = randomUUID();
    await doctorBrowser
      .patch(`${API}/patients/${patient.id}/diagnoses/${missingRecordId}`)
      .send({ label: 'Missing record', expectedVersion: 1 })
      .expect(404);
    await doctorBrowser
      .get(
        `${API}/patients/${patient.id}/diagnoses/${missingRecordId}/versions`,
      )
      .expect(404);

    const deletedPatient = await createPatient();
    await doctorBrowser
      .put(`${API}/patients/${deletedPatient.id}/diagnosis`)
      .send({ label: 'Deleted patient label' })
      .expect(200);
    const deletedRecord = await prisma.patientDiagnosisHistory.findFirstOrThrow(
      {
        where: { patientId: deletedPatient.id },
        select: { id: true },
      },
    );
    await hospitalAdminBrowser
      .delete(`${API}/patients/${deletedPatient.id}`)
      .send({ reason: 'E2E soft delete' })
      .expect(200);
    await doctorBrowser
      .patch(
        `${API}/patients/${deletedPatient.id}/diagnoses/${deletedRecord.id}`,
      )
      .send({ label: 'Should not edit', expectedVersion: 1 })
      .expect(404);
    await doctorBrowser
      .get(
        `${API}/patients/${deletedPatient.id}/diagnoses/${deletedRecord.id}/versions`,
      )
      .expect(404);
  });

  it('rolls back a diagnosis version when its audit write fails', async () => {
    const patient = await createPatient();
    await doctorBrowser
      .put(`${API}/patients/${patient.id}/diagnosis`)
      .send({ label: 'Before audit failure' })
      .expect(200);
    const record = await prisma.patientDiagnosisHistory.findFirstOrThrow({
      where: { patientId: patient.id, endedAt: null },
      select: { id: true },
    });
    const auditCount = await prisma.auditLog.count({
      where: { patientId: patient.id, action: 'UPDATED' },
    });
    const auditSpy = jest
      .spyOn(audit, 'record')
      .mockRejectedValueOnce(new Error('test audit failure'));
    try {
      await doctorBrowser
        .patch(`${API}/patients/${patient.id}/diagnoses/${record.id}`)
        .send({ label: 'Must roll back', expectedVersion: 1 })
        .expect(500);
    } finally {
      auditSpy.mockRestore();
    }
    expect(
      await prisma.patientDiagnosisHistoryVersion.count({
        where: { diagnosisRecordId: record.id },
      }),
    ).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { patientId: patient.id, action: 'UPDATED' },
      }),
    ).toBe(auditCount);
  });

  it('returns only hospital-scoped common safe diagnosis labels', async () => {
    const token = randomUUID().replace(/[0-9-]/g, 'x');
    const common = `Common ${token}`;
    const rare = `Rare ${token}`;
    const numeric = `Condition 5 ${token}`;
    const atSign = `Condition@${token}`;
    const otherHospital = `OtherHospital ${token}`;
    const editedGroup = `EditedGroup ${token}`;
    const beforeEdit = `BeforeEdit ${token}`;
    const deletedLabel = `DeletedLabel ${token}`;
    const addDiagnoses = async (
      hospitalId: string,
      label: string,
      count: number,
    ) => {
      for (let index = 0; index < count; index += 1) {
        const patient = await createPatient(hospitalId);
        await prisma.patientDiagnosisHistory.create({
          data: {
            hospitalId,
            patientId: patient.id,
            diagnosisLabel: index % 2 ? label.toUpperCase() : label,
            createdBy: doctor.id,
            createdByRole: 'doctor',
          },
        });
      }
    };
    await addDiagnoses(hospitalAId, common, 5);
    await addDiagnoses(hospitalAId, rare, 4);
    await addDiagnoses(hospitalAId, numeric, 5);
    await addDiagnoses(hospitalAId, atSign, 5);
    await addDiagnoses(hospitalBId, otherHospital, 5);
    await addDiagnoses(hospitalAId, editedGroup, 4);
    const editedPatient = await createPatient();
    const editedRecord = await prisma.patientDiagnosisHistory.create({
      data: {
        hospitalId: hospitalAId,
        patientId: editedPatient.id,
        diagnosisLabel: beforeEdit,
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
      select: { id: true },
    });
    await doctorBrowser
      .patch(`${API}/patients/${editedPatient.id}/diagnoses/${editedRecord.id}`)
      .send({ label: editedGroup, expectedVersion: 1 })
      .expect(200);
    const deletedSuggestionPatient = await createPatient();
    await prisma.patientDiagnosisHistory.create({
      data: {
        hospitalId: hospitalAId,
        patientId: deletedSuggestionPatient.id,
        diagnosisLabel: deletedLabel,
        createdBy: doctor.id,
        createdByRole: 'doctor',
      },
    });
    await hospitalAdminBrowser
      .delete(`${API}/patients/${deletedSuggestionPatient.id}`)
      .send({ reason: 'E2E suggestion fixture' })
      .expect(200);

    const viewsBeforeSuggestions = await prisma.auditLog.count({
      where: { hospitalId: hospitalAId, action: 'VIEW' },
    });
    const suggestions = body<string[]>(
      await doctorBrowser
        .get(`${API}/diagnosis-suggestions?limit=20`)
        .expect(200),
    );
    expect(suggestions.map((label) => label.toLowerCase())).toContain(
      common.toLowerCase(),
    );
    expect(suggestions.map((label) => label.toLowerCase())).not.toContain(
      rare.toLowerCase(),
    );
    expect(suggestions).not.toContain(numeric);
    expect(suggestions).not.toContain(atSign);
    expect(suggestions).not.toContain(otherHospital);
    expect(suggestions.map((label) => label.toLowerCase())).toContain(
      editedGroup.toLowerCase(),
    );
    expect(suggestions).not.toContain(beforeEdit);
    expect(suggestions).not.toContain(deletedLabel);
    expect(
      await prisma.auditLog.count({
        where: { hospitalId: hospitalAId, action: 'VIEW' },
      }),
    ).toBe(viewsBeforeSuggestions);
    expect(suggestions.every((label) => typeof label === 'string')).toBe(true);
    await doctorBrowser
      .get(`${API}/diagnosis-suggestions?limit=21`)
      .expect(400);
    await systemAdminBrowser
      .get(`${API}/diagnosis-suggestions?limit=5`)
      .expect(403);
  });

  it('audits photo changes and lists five most-recent visible patients', async () => {
    const profilePatient = await createPatient();
    const uploaded = body<{ id: string }>(
      await upload(profilePatient.id).expect(201),
    );
    await upload(profilePatient.id).expect(201);
    await doctorBrowser
      .delete(`${API}/patients/${profilePatient.id}/photo`)
      .expect(200);
    const photoAudits = await prisma.auditLog.findMany({
      where: {
        patientId: profilePatient.id,
        userId: doctor.id,
        itemType: 'photo',
      },
    });
    expect(
      photoAudits.filter(({ action }) => action === 'CREATED'),
    ).toHaveLength(2);
    expect(
      photoAudits.filter(({ action }) => action === 'SOFT_DELETED'),
    ).toHaveLength(1);
    expect(
      photoAudits.map(({ changes }) => JSON.stringify(changes)).join(' '),
    ).not.toContain('fileKey');
    expect(
      await prisma.patientPhoto.findFirstOrThrow({
        where: { id: uploaded.id },
      }),
    ).toMatchObject({ isCurrent: false });

    const recentPatients = await Promise.all(
      Array.from({ length: 8 }, () => createPatient()),
    );
    for (const patient of recentPatients) {
      await doctorBrowser.get(`${API}/patients/${patient.id}`).expect(200);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await doctorBrowser
      .post(`${API}/patients/${recentPatients[6].id}/hide`)
      .expect(201);
    await hospitalAdminBrowser
      .delete(`${API}/patients/${recentPatients[7].id}`)
      .send({ reason: 'E2E recently viewed exclusion' })
      .expect(200);

    const recent = body<Array<{ id: string; photoUrl: string | null }>>(
      await doctorBrowser.get(`${API}/patients/recent`).expect(200),
    );
    expect(recent).toHaveLength(5);
    expect(recent.map(({ id }) => id)).toEqual(
      recentPatients
        .slice(1, 6)
        .reverse()
        .map(({ id }) => id),
    );
    expect(recent.map(({ id }) => id)).not.toContain(recentPatients[6].id);
    expect(recent.map(({ id }) => id)).not.toContain(recentPatients[7].id);
    expect(recent.every(({ photoUrl }) => photoUrl === null)).toBe(true);
  });
});
