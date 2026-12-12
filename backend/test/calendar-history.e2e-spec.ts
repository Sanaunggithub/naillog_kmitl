import { VersioningType, ValidationPipe } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const PASSWORD = 'CalendarHistory123';
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString(
  'base64',
);
type Browser = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type TestPatient = { id: string; patientHn: string; updatedAt: string };

function body<T>(response: { body: unknown }): T {
  return response.body as T;
}

describe('Calendar and patient history (BR-02/06/07/16; FR-HIST)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let hospitalAId: string;
  let hospitalBId: string;
  let grantorId: string;
  let actor: TestUser;
  let secondActor: TestUser;
  let actorBrowser: Browser;
  let image: Buffer;
  const storage = new InMemoryStorageFake();
  const userIds: string[] = [];
  const patientIds: string[] = [];
  const historyPatientIds: string[] = [];
  const calendarPatientIds: string[] = [];
  const tagIds: string[] = [];
  const photoLogIds: string[] = [];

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
    const grantor = await prisma.userEmailAddress.findFirst({
      where: { email: 'sysadmin@naillog.test' },
      select: { userId: true },
    });
    if (!hospitalAId || !hospitalBId || !grantor) {
      throw new Error('Seed TEST_DATABASE_URL before e2e tests');
    }
    grantorId = grantor.userId;
    await cleanupInterruptedFixtures();
    await prisma.consentStatementVersion.findFirstOrThrow({
      where: { hospitalId: hospitalAId, status: 'published' },
      select: { id: true },
    });

    actor = await createTestUser('calendar-history-actor', [
      hospitalAId,
      hospitalBId,
    ]);
    secondActor = await createTestUser('calendar-history-second', [
      hospitalAId,
    ]);
    actorBrowser = await login(actor, hospitalAId);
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
      if (patientIds.length) {
        const historyWhere = { id: { in: historyPatientIds } };
        const calendarWhere = { id: { in: calendarPatientIds } };
        const calendarLogs = await prisma.photoLog.findMany({
          where: { patientId: { in: calendarPatientIds } },
          select: { id: true },
        });
        if (calendarLogs.length) {
          await prisma.photoLog.deleteMany({
            where: { id: { in: calendarLogs.map(({ id }) => id) } },
          });
        }
        await prisma.userTagAssignment.deleteMany({
          where: { patientId: { in: patientIds } },
        });
        await prisma.userHiddenPatient.deleteMany({
          where: { patientId: { in: patientIds } },
        });
        await prisma.patient.deleteMany({ where: calendarWhere });
        await prisma.patient.updateMany({
          where: historyWhere,
          data: { status: 'deleted', deletedAt: new Date() },
        });
        await prisma.photoLog.updateMany({
          where: { patientId: { in: historyPatientIds } },
          data: { status: 'deleted', deletedAt: new Date() },
        });
        await prisma.photo.updateMany({
          where: { patientId: { in: historyPatientIds } },
          data: { status: 'deleted', deletedAt: new Date() },
        });
        await prisma.note.updateMany({
          where: {
            photoLog: { is: { patientId: { in: historyPatientIds } } },
          },
          data: { status: 'deleted', deletedAt: new Date() },
        });
      }
      if (tagIds.length) {
        await prisma.userTag.deleteMany({ where: { id: { in: tagIds } } });
      }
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
        const memberships = await prisma.hospitalMembership.findMany({
          where: { userId: { in: userIds } },
          select: { id: true },
        });
        const membershipIds = memberships.map(({ id }) => id);
        if (membershipIds.length) {
          await prisma.membershipRole.deleteMany({
            where: { membershipId: { in: membershipIds } },
          });
        }
        await prisma.hospitalMembership.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.updateMany({
          where: { id: { in: userIds } },
          data: { status: 'disabled' },
        });
        await prisma.userEmailAddress.updateMany({
          where: { userId: { in: userIds } },
          data: { isUserActive: false },
        });
      }
    }
    storage.objects.clear();
    await app?.close();
  });

  async function createTestUser(
    prefix: string,
    hospitalIds: string[],
  ): Promise<TestUser> {
    const email = `${prefix}@naillog.test`;
    const existing = await prisma.userEmailAddress.findFirst({
      where: { email },
      select: { id: true, userId: true },
    });
    const user = existing
      ? await prisma.user.update({
          where: { id: existing.userId },
          data: {
            status: 'active',
            passwordHash: await bcrypt.hash(PASSWORD, 10),
            firstName: 'Test',
            lastName: prefix,
            timeZone: 'Asia/Bangkok',
          },
          select: { id: true },
        })
      : await prisma.user.create({
          data: {
            passwordHash: await bcrypt.hash(PASSWORD, 10),
            firstName: 'Test',
            lastName: prefix,
            timeZone: 'Asia/Bangkok',
          },
          select: { id: true },
        });
    if (!userIds.includes(user.id)) userIds.push(user.id);
    const emailAddress = existing
      ? await prisma.userEmailAddress.update({
          where: { id: existing.id },
          data: { isUserActive: true, verifiedAt: new Date() },
          select: { id: true },
        })
      : await prisma.userEmailAddress.create({
          data: {
            userId: user.id,
            email,
            verifiedAt: new Date(),
          },
          select: { id: true },
        });
    for (const hospitalId of hospitalIds) {
      const membership = await prisma.hospitalMembership.upsert({
        where: {
          userId_hospitalId: { userId: user.id, hospitalId },
        },
        update: { status: 'active', emailAddressId: emailAddress.id },
        create: {
          userId: user.id,
          hospitalId,
          emailAddressId: emailAddress.id,
        },
        select: { id: true },
      });
      const membershipRole = await prisma.membershipRole.findFirst({
        where: { membershipId: membership.id, role: 'doctor' },
        select: { id: true },
      });
      if (membershipRole) {
        await prisma.membershipRole.update({
          where: { id: membershipRole.id },
          data: { revokedAt: null, revokedBy: null },
        });
      } else {
        await prisma.membershipRole.create({
          data: {
            membershipId: membership.id,
            role: 'doctor',
            grantedBy: grantorId,
          },
        });
      }
    }
    return { id: user.id, email };
  }

  async function cleanupInterruptedFixtures() {
    const staleUsers = await prisma.user.findMany({
      where: {
        lastName: { startsWith: 'calendar-history-' },
        id: { not: grantorId },
      },
      select: { id: true },
    });
    const staleUserIds = staleUsers.map(({ id }) => id);
    if (!staleUserIds.length) return;

    const staleCalendarPatients = await prisma.patient.findMany({
      where: {
        createdBy: { in: staleUserIds },
        firstName: { in: ['Visible', 'Hidden', 'Deleted', 'OtherHospital'] },
      },
      select: { id: true },
    });
    const staleCalendarPatientIds = staleCalendarPatients.map(({ id }) => id);
    if (staleCalendarPatientIds.length) {
      await prisma.photoLog.deleteMany({
        where: { patientId: { in: staleCalendarPatientIds } },
      });
      await prisma.userTagAssignment.deleteMany({
        where: { patientId: { in: staleCalendarPatientIds } },
      });
      await prisma.userHiddenPatient.deleteMany({
        where: { patientId: { in: staleCalendarPatientIds } },
      });
      await prisma.patient.deleteMany({
        where: { id: { in: staleCalendarPatientIds } },
      });
    }

    const staleHistoryPatients = await prisma.patient.findMany({
      where: {
        createdBy: { in: staleUserIds },
        firstName: 'Calendar',
      },
      select: { id: true },
    });
    const staleHistoryPatientIds = staleHistoryPatients.map(({ id }) => id);
    if (staleHistoryPatientIds.length) {
      await prisma.patient.updateMany({
        where: { id: { in: staleHistoryPatientIds } },
        data: { status: 'deleted', deletedAt: new Date() },
      });
      await prisma.photoLog.updateMany({
        where: { patientId: { in: staleHistoryPatientIds } },
        data: { status: 'deleted', deletedAt: new Date() },
      });
      await prisma.photo.updateMany({
        where: { patientId: { in: staleHistoryPatientIds } },
        data: { status: 'deleted', deletedAt: new Date() },
      });
      await prisma.note.updateMany({
        where: {
          photoLog: { is: { patientId: { in: staleHistoryPatientIds } } },
        },
        data: { status: 'deleted', deletedAt: new Date() },
      });
    }
    await prisma.userTagAssignment.deleteMany({
      where: { userId: { in: staleUserIds } },
    });
    await prisma.userHiddenPatient.deleteMany({
      where: { userId: { in: staleUserIds } },
    });
    await prisma.userTag.deleteMany({
      where: { userId: { in: staleUserIds } },
    });
    const staleMemberships = await prisma.hospitalMembership.findMany({
      where: { userId: { in: staleUserIds } },
      select: { id: true },
    });
    const staleMembershipIds = staleMemberships.map(({ id }) => id);
    if (staleMembershipIds.length) {
      await prisma.membershipRole.deleteMany({
        where: { membershipId: { in: staleMembershipIds } },
      });
    }
    await prisma.userHospitalPreference.deleteMany({
      where: { userId: { in: staleUserIds } },
    });
    await prisma.userSession.deleteMany({
      where: { userId: { in: staleUserIds } },
    });
    await prisma.loginAttempt.deleteMany({
      where: { userId: { in: staleUserIds } },
    });
    await prisma.hospitalMembership.deleteMany({
      where: { userId: { in: staleUserIds } },
    });
    await prisma.user.updateMany({
      where: { id: { in: staleUserIds } },
      data: { status: 'disabled' },
    });
    await prisma.userEmailAddress.updateMany({
      where: { userId: { in: staleUserIds } },
      data: { isUserActive: false },
    });
  }

  async function login(user: TestUser, hospitalId: string): Promise<Browser> {
    const browser = request.agent(app.getHttpServer());
    const response = await browser
      .post(`${API}/auth/app/login`)
      .send({ identifier: user.email, password: PASSWORD })
      .expect(200);
    const result = body<{
      requiresHospitalChoice?: boolean;
      loginTicket?: string;
    }>(response);
    if (result.requiresHospitalChoice) {
      await browser
        .post(`${API}/auth/select-hospital`)
        .send({ loginTicket: result.loginTicket, hospitalId })
        .expect(200);
    }
    return browser;
  }

  async function createPatient(browser: Browser): Promise<TestPatient> {
    const result = await browser
      .post(`${API}/patients`)
      .send({
        patientHn: `CAL-${randomUUID().slice(0, 8)}`,
        firstName: 'Calendar',
        lastName: `History${randomUUID().replace(/[^a-z]/g, 'a')}`,
        gender: 'other',
        dateOfBirth: '1984-05-06',
        nationality: 'TH',
        consent: {
          language: 'en',
          signatureImage: SIGNATURE,
          signerName: 'Test Patient',
          signerRole: 'legal_representative',
          relationship: 'parent',
        },
      })
      .expect(201);
    const patient = body<TestPatient>(result);
    patientIds.push(patient.id);
    historyPatientIds.push(patient.id);
    return patient;
  }

  async function createCalendarPatient(
    firstName: string,
    hospitalId = hospitalAId,
  ) {
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientHn: `CAL-${randomUUID().slice(0, 8)}`,
        firstName,
        lastName: 'Calendar',
        createdBy: actor.id,
        createdByRole: 'doctor',
      },
      select: { id: true },
    });
    patientIds.push(patient.id);
    calendarPatientIds.push(patient.id);
    return patient.id;
  }

  async function createLog(
    patientId: string,
    capturedBy: string,
    capturedAt: string,
    options: { status?: string; deletedAt?: Date } = {},
  ) {
    const log = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalAId,
        patientId,
        capturedBy,
        capturedByRole: 'doctor',
        capturedAt: new Date(capturedAt),
        ...(options.status ? { status: options.status } : {}),
        ...(options.deletedAt ? { deletedAt: options.deletedAt } : {}),
      },
      select: { id: true },
    });
    photoLogIds.push(log.id);
    return log.id;
  }

  it('groups logs by Bangkok date and applies hidden, deleted, hospital and mine filters', async () => {
    const visiblePatient = await createCalendarPatient('Visible');
    const hiddenPatient = await createCalendarPatient('Hidden');
    const deletedPatient = await createCalendarPatient('Deleted');
    const otherHospitalPatient = await createCalendarPatient(
      'OtherHospital',
      hospitalBId,
    );
    const tag = await prisma.userTag.create({
      data: {
        userId: actor.id,
        hospitalId: hospitalAId,
        tagName: `Calendar-${randomUUID().slice(0, 6)}`,
        color: 'blue',
      },
      select: { id: true, tagName: true },
    });
    tagIds.push(tag.id);
    // Another user's tag on the same patient must never show up (BR-06).
    const otherUsersTag = await prisma.userTag.create({
      data: {
        userId: secondActor.id,
        hospitalId: hospitalAId,
        tagName: `Other-${randomUUID().slice(0, 6)}`,
        color: 'red',
      },
      select: { id: true },
    });
    tagIds.push(otherUsersTag.id);
    await prisma.userTagAssignment.create({
      data: {
        tagId: otherUsersTag.id,
        userId: secondActor.id,
        hospitalId: hospitalAId,
        patientId: visiblePatient,
      },
    });
    await prisma.userTagAssignment.create({
      data: {
        tagId: tag.id,
        userId: actor.id,
        hospitalId: hospitalAId,
        patientId: visiblePatient,
      },
    });
    await prisma.userHiddenPatient.create({
      data: {
        userId: actor.id,
        hospitalId: hospitalAId,
        patientId: hiddenPatient,
      },
    });
    await prisma.patient.update({
      where: { id: deletedPatient },
      data: { status: 'deleted', deletedAt: new Date() },
    });

    await createLog(visiblePatient, actor.id, '2026-12-01T16:55:00.000Z');
    await createLog(visiblePatient, secondActor.id, '2026-12-01T16:58:00.000Z');
    await createLog(visiblePatient, secondActor.id, '2026-12-01T17:05:00.000Z');
    await createLog(hiddenPatient, actor.id, '2026-12-01T16:57:00.000Z');
    await createLog(deletedPatient, actor.id, '2026-12-01T16:59:00.000Z');
    await createLog(visiblePatient, actor.id, '2026-12-01T16:56:00.000Z', {
      status: 'deleted',
      deletedAt: new Date(),
    });
    await prisma.photoLog.create({
      data: {
        hospitalId: hospitalBId,
        patientId: otherHospitalPatient,
        capturedBy: actor.id,
        capturedByRole: 'doctor',
        capturedAt: new Date('2026-12-01T16:55:00.000Z'),
      },
    });

    const allResponse = await actorBrowser
      .get(`${API}/calendar?month=2026-12&scope=all`)
      .expect(200);
    expect(
      body<{ dates: Array<{ date: string; logCount: number }> }>(allResponse)
        .dates,
    ).toEqual([
      { date: '2026-12-01', logCount: 2 },
      { date: '2026-12-02', logCount: 1 },
    ]);

    const mineResponse = await actorBrowser
      .get(`${API}/calendar?month=2026-12&scope=mine`)
      .expect(200);
    expect(
      body<{ dates: Array<{ date: string; logCount: number }> }>(mineResponse)
        .dates,
    ).toEqual([{ date: '2026-12-01', logCount: 1 }]);

    const tagged = await actorBrowser
      .get(`${API}/calendar?month=2026-12&tagIds=${tag.id}`)
      .expect(200);
    expect(
      body<{ dates: Array<{ date: string; logCount: number }> }>(tagged).dates,
    ).toEqual([
      { date: '2026-12-01', logCount: 2 },
      { date: '2026-12-02', logCount: 1 },
    ]);

    const hiddenResponse = await actorBrowser
      .get(`${API}/calendar?month=2026-12&showHidden=true`)
      .expect(200);
    expect(
      body<{ dates: Array<{ date: string; logCount: number }> }>(hiddenResponse)
        .dates,
    ).toEqual([
      { date: '2026-12-01', logCount: 3 },
      { date: '2026-12-02', logCount: 1 },
    ]);

    const day = await actorBrowser
      .get(`${API}/calendar/day?date=2026-12-01&scope=all`)
      .expect(200);
    const dayItems = body<{
      items: Array<{
        patient: {
          id: string;
          name: string;
          patientHn: string;
          tags: Array<{ id: string; name: string; color: string }>;
        };
        capturedBy: { name: string };
        photoCount: number;
      }>;
    }>(day).items;
    expect(dayItems).toHaveLength(2);
    expect(dayItems.map(({ patient }) => patient.id)).toEqual([
      visiblePatient,
      visiblePatient,
    ]);
    expect(dayItems.map(({ patient }) => patient)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Visible Calendar' }),
      ]),
    );
    expect(dayItems.map(({ capturedBy }) => capturedBy.name)).toEqual(
      expect.arrayContaining([
        'Test calendar-history-actor',
        'Test calendar-history-second',
      ]),
    );
    expect(dayItems.map(({ photoCount }) => photoCount)).toEqual([0, 0]);
    for (const { patient } of dayItems) {
      expect(patient.tags).toEqual([
        { id: tag.id, name: tag.tagName, color: 'blue' },
      ]);
    }

    const mineDay = await actorBrowser
      .get(`${API}/calendar/day?date=2026-12-01&scope=mine`)
      .expect(200);
    expect(
      body<{ items: Array<{ capturedBy: { id: string } }> }>(mineDay).items,
    ).toHaveLength(1);
    expect(
      body<{ items: Array<{ capturedBy: { id: string } }> }>(mineDay).items[0]
        .capturedBy.id,
    ).toBe(actor.id);

    const hiddenDay = await actorBrowser
      .get(`${API}/calendar/day?date=2026-12-01&showHidden=true`)
      .expect(200);
    expect(body<{ items: unknown[] }>(hiddenDay).items).toHaveLength(3);

    const taggedDay = await actorBrowser
      .get(`${API}/calendar/day?date=2026-12-02&tagIds=${tag.id}`)
      .expect(200);
    expect(body<{ items: unknown[] }>(taggedDay).items).toHaveLength(1);
  });

  it('returns a patient-scoped, hospital-scoped and paginated audit history (FR-HIST)', async () => {
    const patient = await createPatient(actorBrowser);
    const siblingPatient = await createPatient(actorBrowser);
    const hospitalBBrowser = await login(actor, hospitalBId);
    const otherHospitalPatient = await createPatient(hospitalBBrowser);
    await actorBrowser
      .get(`${API}/patients/${otherHospitalPatient.id}/history`)
      .expect(404);

    const updatedPatientResponse = await actorBrowser
      .patch(`${API}/patients/${patient.id}`)
      .send({
        expectedUpdatedAt: patient.updatedAt,
        firstName: 'UpdatedCalendar',
      })
      .expect(200);
    const updatedPatient = body<{ id: string }>(updatedPatientResponse);
    const photoResponse = await actorBrowser
      .post(`${API}/patients/${patient.id}/photos`)
      .attach('file', image, 'capture.png')
      .field('area', 'left_hand')
      .field('digit', '1')
      .field('mode', 'clinical')
      .field('takenAt', '2026-12-01T16:50:00.000Z')
      .field('source', 'camera')
      .field('clientSessionId', randomUUID())
      .field('idempotencyKey', randomUUID())
      .field('startNewLog', 'true')
      .expect(201);
    const photo = body<{ id: string; photoLogId: string }>(photoResponse);
    photoLogIds.push(photo.photoLogId);
    await actorBrowser
      .patch(`${API}/photos/${photo.id}`)
      .send({ digit: 2, rotationDegrees: 90 })
      .expect(200);
    await actorBrowser
      .patch(`${API}/photo-logs/${photo.photoLogId}`)
      .send({ capturedAt: '2026-12-01T16:52:00.000Z' })
      .expect(200);
    const noteResponse = await actorBrowser
      .post(`${API}/photo-logs/${photo.photoLogId}/notes`)
      .send({ text: 'History note' })
      .expect(201);
    const note = body<{ id: string }>(noteResponse);
    await actorBrowser
      .patch(`${API}/notes/${note.id}`)
      .send({ text: 'Edited history note' })
      .expect(200);
    await actorBrowser.delete(`${API}/notes/${note.id}`).expect(200);
    await actorBrowser
      .delete(`${API}/photos/${photo.id}`)
      .send({ reason: 'History test deletion' })
      .expect(200);
    await actorBrowser
      .delete(`${API}/photo-logs/${photo.photoLogId}`)
      .send({ reason: 'History test deletion' })
      .expect(200);
    await actorBrowser
      .post(`${API}/patients/${patient.id}/consent/withdraw`)
      .send({ reason: 'History test withdrawal' })
      .expect(201);

    const ids = new Set<string>();
    const seen: Array<{ itemType: string; action: string; changes: unknown }> =
      [];
    let cursor: string | null = null;
    do {
      const page = await actorBrowser
        .get(`${API}/patients/${patient.id}/history`)
        .query({ limit: 3, ...(cursor ? { cursor } : {}) })
        .expect(200);
      const response: { body: unknown } = page;
      const result = body<{
        items: Array<{
          id: string;
          itemType: string;
          action: string;
          changes: unknown;
          role: string;
          user: { name: string } | null;
        }>;
        nextCursor: string | null;
      }>(response);
      for (const entry of result.items) {
        expect(ids.has(entry.id)).toBe(false);
        ids.add(entry.id);
        expect(entry.role).toBe('doctor');
        expect(entry.user?.name).toContain('Test calendar-history-actor');
        expect(entry.action).not.toBe('VIEW');
        seen.push(entry);
      }
      cursor = result.nextCursor;
    } while (cursor);

    expect(seen).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ itemType: 'patient', action: 'CREATED' }),
        expect.objectContaining({ itemType: 'patient', action: 'UPDATED' }),
        expect.objectContaining({ itemType: 'consent', action: 'CREATED' }),
        expect.objectContaining({ itemType: 'consent', action: 'UPDATED' }),
        expect.objectContaining({ itemType: 'photo_log', action: 'CREATED' }),
        expect.objectContaining({ itemType: 'photo_log', action: 'UPDATED' }),
        expect.objectContaining({
          itemType: 'photo_log',
          action: 'SOFT_DELETED',
        }),
        expect.objectContaining({ itemType: 'photo', action: 'CREATED' }),
        expect.objectContaining({ itemType: 'photo', action: 'UPDATED' }),
        expect.objectContaining({ itemType: 'photo', action: 'SOFT_DELETED' }),
        expect.objectContaining({ itemType: 'note', action: 'CREATED' }),
        expect.objectContaining({ itemType: 'note', action: 'UPDATED' }),
        expect.objectContaining({ itemType: 'note', action: 'SOFT_DELETED' }),
      ]),
    );
    expect(updatedPatient).toHaveProperty('id', patient.id);
    expect(seen.map(({ itemType }) => itemType)).not.toContain('session');
    expect(JSON.stringify(seen)).not.toMatch(
      /fileKey|storageKey|signatureFileKey/i,
    );
    const ownPatientItems = body<{
      items: Array<{ itemId: string | null }>;
    }>(
      await actorBrowser
        .get(`${API}/patients/${patient.id}/history`)
        .expect(200),
    ).items;
    const siblingHistory = body<{
      items: Array<{ itemId: string | null }>;
    }>(
      await actorBrowser
        .get(`${API}/patients/${siblingPatient.id}/history`)
        .expect(200),
    ).items;
    expect(ownPatientItems.map(({ itemId }) => itemId)).not.toContain(
      siblingPatient.id,
    );
    expect(siblingHistory.map(({ itemId }) => itemId)).toContain(
      siblingPatient.id,
    );
  });

  it('denies system-admin access to both resources', async () => {
    await prisma.userEmailAddress.findFirstOrThrow({
      where: { email: 'sysadmin@naillog.test' },
      select: { userId: true },
    });
    const browser = request.agent(app.getHttpServer());
    await browser
      .post(`${API}/auth/system-admin/login`)
      .send({ identifier: 'sysadmin@naillog.test', password: 'Password123' })
      .expect(200);
    await browser.get(`${API}/calendar?month=2026-12`).expect(403);
    await browser.get(`${API}/patients/${randomUUID()}/history`).expect(403);
  });
});
