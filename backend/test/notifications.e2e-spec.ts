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
import {
  EmailService,
  type NotificationEmail,
} from '../src/email/email.service';
import {
  NotificationsService,
  notificationContent,
} from '../src/notifications/notifications.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
type TestAgent = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type AuthInterface = 'app' | 'hospital_admin_web' | 'system_admin_web';
type TestRole = 'doctor' | 'hospital_admin' | 'hospital_staff' | 'system_admin';
type NotificationListResponse = {
  items: Array<{
    id: string;
    type: string;
    title: string;
    body: string;
    hospitalName: string | null;
    createdAt: string;
    readAt: string | null;
  }>;
  nextCursor: string | null;
};

function bodyAs<T>(response: { body: unknown }): T {
  return response.body as T;
}

describe('Notifications API and triggers (FR-NOT-01/02/03, FR-PI-09)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let notificationService: NotificationsService;
  let hospitalId: string;
  let hospitalName: string;
  let systemAdmin: TestUser;
  let hospitalAdmin: TestUser;
  let roleTarget: TestUser;
  let systemRoleTarget: TestUser;
  let profileTarget: TestUser;
  let statusTarget: TestUser;
  let noteAuthor: TestUser;
  let noteEditor: TestUser;
  let rollbackTarget: TestUser;
  let emailFailureTarget: TestUser;
  let inAppOptOutTarget: TestUser;
  let inboxOther: TestUser;
  let patientId: string;
  let patientHn: string;
  let noteId: string;
  let systemAdminAgent: TestAgent;
  let hospitalAdminAgent: TestAgent;
  let roleTargetAgent: TestAgent;
  let inboxOtherAgent: TestAgent;
  let noteEditorAgent: TestAgent;
  let inAppOptOutAgent: TestAgent;
  const users = new Map<string, TestUser>();
  const sessions = new Set<string>();
  const createdHospitals = new Set<string>();
  const createdPatients = new Set<string>();
  const createdPhotoLogs = new Set<string>();
  const createdNotes = new Set<string>();
  const sendNotification = jest
    .fn<Promise<void>, [NotificationEmail]>()
    .mockResolvedValue(undefined);

  async function createUser(label: string): Promise<TestUser> {
    const email = `${label}-${randomUUID()}@notifications.test`;
    const user = await prisma.user.create({
      data: {
        firstName: label,
        lastName: 'NotificationTest',
        passwordHash: await bcrypt.hash('Password123', 4),
      },
      select: { id: true },
    });
    const created = { id: user.id, email };
    users.set(user.id, created);
    await prisma.userEmailAddress.create({
      data: { userId: user.id, email },
    });
    return created;
  }

  async function addMembership(
    user: TestUser,
    role: Exclude<TestRole, 'system_admin'>,
  ) {
    const email = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId: user.id, email: user.email },
      select: { id: true },
    });
    const membership = await prisma.hospitalMembership.create({
      data: {
        userId: user.id,
        hospitalId,
        emailAddressId: email.id,
      },
      select: { id: true },
    });
    await prisma.membershipRole.create({
      data: {
        membershipId: membership.id,
        role,
        grantedBy: systemAdmin.id,
      },
    });
  }

  async function createAgent(
    user: TestUser,
    authInterface: AuthInterface,
    role: TestRole,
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
        currentHospitalId:
          authInterface === 'system_admin_web' ? null : hospitalId,
        currentRole: authInterface === 'system_admin_web' ? null : role,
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

  async function notificationCounts() {
    const groups = await prisma.userNotification.groupBy({
      by: ['userId'],
      where: { userId: { in: [...users.keys()] } },
      _count: { _all: true },
    });
    return new Map(groups.map(({ userId, _count }) => [userId, _count._all]));
  }

  async function expectOnlyRecipientChange(
    recipientId: string,
    action: () => Promise<unknown>,
  ) {
    const before = await notificationCounts();
    await action();
    const after = await notificationCounts();
    for (const id of users.keys()) {
      const difference = (after.get(id) ?? 0) - (before.get(id) ?? 0);
      expect(difference).toBe(id === recipientId ? 1 : 0);
    }
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .overrideProvider(EmailService)
      .useValue({ sendNotification })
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
    notificationService = app.get(NotificationsService);

    systemAdmin = await createUser('system-admin');
    const systemEmail = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId: systemAdmin.id },
      select: { id: true },
    });
    await prisma.systemAdminGrant.create({
      data: {
        userId: systemAdmin.id,
        emailAddressId: systemEmail.id,
        grantedBy: systemAdmin.id,
      },
    });
    const hospital = await prisma.hospital.create({
      data: {
        nameEn: `Notification Test Hospital ${randomUUID()}`,
        address: 'Notification test address',
        phoneNumber: '+6621234567',
        createdBy: systemAdmin.id,
      },
      select: { id: true, nameEn: true },
    });
    hospitalId = hospital.id;
    hospitalName = hospital.nameEn;
    createdHospitals.add(hospitalId);

    hospitalAdmin = await createUser('hospital-admin');
    roleTarget = await createUser('role-target');
    systemRoleTarget = await createUser('system-role-target');
    profileTarget = await createUser('profile-target');
    statusTarget = await createUser('status-target');
    noteAuthor = await createUser('note-author');
    noteEditor = await createUser('note-editor');
    rollbackTarget = await createUser('rollback-target');
    emailFailureTarget = await createUser('email-failure-target');
    inAppOptOutTarget = await createUser('in-app-opt-out-target');
    inboxOther = await createUser('inbox-other');

    await addMembership(hospitalAdmin, 'hospital_admin');
    await addMembership(roleTarget, 'doctor');
    await addMembership(systemRoleTarget, 'hospital_staff');
    await addMembership(profileTarget, 'doctor');
    await addMembership(statusTarget, 'doctor');
    await addMembership(noteAuthor, 'doctor');
    await addMembership(noteEditor, 'doctor');
    await addMembership(rollbackTarget, 'doctor');
    await addMembership(emailFailureTarget, 'doctor');
    await addMembership(inAppOptOutTarget, 'doctor');
    await addMembership(inboxOther, 'doctor');
    await prisma.userHospitalPreference.create({
      data: {
        userId: roleTarget.id,
        hospitalId,
        notificationSettings: {
          role_added: { inApp: true, email: false },
          role_removed: { inApp: false, email: false },
        },
      },
    });
    await prisma.userHospitalPreference.create({
      data: {
        userId: statusTarget.id,
        hospitalId,
        notificationSettings: {
          account_disabled: { inApp: false, email: false },
        },
      },
    });
    await prisma.userHospitalPreference.create({
      data: {
        userId: inAppOptOutTarget.id,
        hospitalId,
        notificationSettings: {
          role_added: { inApp: false, email: true },
        },
      },
    });

    patientHn = `N-${randomUUID().slice(0, 12)}`;
    const patient = await prisma.patient.create({
      data: {
        hospitalId,
        patientHn,
        firstName: 'PatientNameDenylist',
        lastName: 'ClinicalTestPatient',
        createdBy: noteEditor.id,
        createdByRole: 'doctor',
      },
      select: { id: true },
    });
    patientId = patient.id;
    createdPatients.add(patientId);
    const photoLog = await prisma.photoLog.create({
      data: {
        hospitalId,
        patientId,
        capturedAt: new Date(),
        capturedBy: noteEditor.id,
        capturedByRole: 'doctor',
      },
      select: { id: true },
    });
    createdPhotoLogs.add(photoLog.id);
    const note = await prisma.note.create({
      data: {
        hospitalId,
        photoLogId: photoLog.id,
        authorId: noteAuthor.id,
        authorRole: 'doctor',
        currentText: 'clinical note text denylist',
      },
      select: { id: true },
    });
    noteId = note.id;
    createdNotes.add(noteId);

    systemAdminAgent = await createAgent(
      systemAdmin,
      'system_admin_web',
      'system_admin',
    );
    hospitalAdminAgent = await createAgent(
      hospitalAdmin,
      'hospital_admin_web',
      'hospital_admin',
    );
    roleTargetAgent = await createAgent(roleTarget, 'app', 'doctor');
    inboxOtherAgent = await createAgent(inboxOther, 'app', 'doctor');
    noteEditorAgent = await createAgent(noteEditor, 'app', 'doctor');
    inAppOptOutAgent = await createAgent(inAppOptOutTarget, 'app', 'doctor');
  });

  afterAll(async () => {
    if (prisma) {
      const userIds = [...users.keys()];
      if (userIds.length) {
        await prisma.userNotification.deleteMany({
          where: { userId: { in: userIds } },
        });
      }
      if (
        noteId &&
        createdPhotoLogs.size &&
        patientId &&
        createdHospitals.size &&
        noteEditor
      ) {
        const now = new Date();
        await prisma.note.update({
          where: { id: noteId },
          data: { status: 'deleted', deletedAt: now, deletedBy: noteEditor.id },
        });
        await prisma.photoLog.updateMany({
          where: { id: { in: [...createdPhotoLogs] } },
          data: { status: 'deleted', deletedAt: now, deletedBy: noteEditor.id },
        });
        await prisma.patient.update({
          where: { id: patientId },
          data: { status: 'deleted', deletedAt: now, deletedBy: noteEditor.id },
        });
        await prisma.hospital.updateMany({
          where: { id: { in: [...createdHospitals] } },
          data: {
            status: 'deleted',
            deletedAt: now,
            deletedBy: noteEditor.id,
            createdBy: null,
          },
        });
      }
      if (sessions.size) {
        await prisma.userSession.deleteMany({
          where: { id: { in: [...sessions] } },
        });
      }
      if (userIds.length) {
        await prisma.userHospitalPreference.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.membershipRole.deleteMany({
          where: {
            OR: [
              { membership: { userId: { in: userIds } } },
              { grantedBy: { in: userIds } },
              { revokedBy: { in: userIds } },
            ],
          },
        });
        await prisma.hospitalMembership.deleteMany({
          where: {
            OR: [
              { userId: { in: userIds } },
              { hospitalId: { in: [...createdHospitals] } },
            ],
          },
        });
        await prisma.systemAdminGrant.deleteMany({
          where: {
            OR: [
              { userId: { in: userIds } },
              { grantedBy: { in: userIds } },
              { revokedBy: { in: userIds } },
            ],
          },
        });
        await prisma.userEmailAddress.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.updateMany({
          where: { id: { in: userIds } },
          data: { disabledBy: null },
        });
        // note_versions is append-only; retain its dedicated soft-deleted test chain.
        const retainedIds = [noteAuthor?.id, noteEditor?.id].filter(
          (id): id is string => !!id,
        );
        await prisma.user.deleteMany({
          where: {
            id: { in: userIds.filter((id) => !retainedIds.includes(id)) },
          },
        });
      }
    }
    await app?.close();
    sendNotification.mockReset();
  });

  it('creates exactly one scoped role notification from hospital-admin APIs', async () => {
    sendNotification.mockClear();
    await expectOnlyRecipientChange(roleTarget.id, async () => {
      await hospitalAdminAgent
        .post(`${API}/hospital-admin/users/${roleTarget.id}/roles`)
        .send({ role: 'hospital_staff' })
        .expect(201);
    });
    let rows = await prisma.userNotification.findMany({
      where: { userId: roleTarget.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.type).toBe('role_added');
    expect(rows[0]?.payload).toMatchObject({
      hospitalName,
      role: 'hospital_staff',
      actorName: 'hospital-admin NotificationTest',
      actorRole: 'hospital_admin',
    });
    expect(sendNotification).not.toHaveBeenCalled();

    await expectOnlyRecipientChange(roleTarget.id, async () => {
      await hospitalAdminAgent
        .delete(
          `${API}/hospital-admin/users/${roleTarget.id}/roles/hospital_staff`,
        )
        .send({ confirm: false })
        .expect(200);
    });
    rows = await prisma.userNotification.findMany({
      where: { userId: roleTarget.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows).toHaveLength(2);
    expect(rows[1]?.type).toBe('role_removed');
    expect(sendNotification).not.toHaveBeenCalled();
    expect((rows[1]?.payload as { inAppEnabled?: boolean }).inAppEnabled).toBe(
      true,
    );
  });

  it('creates exactly one notification for system-admin role changes', async () => {
    await expectOnlyRecipientChange(systemRoleTarget.id, async () => {
      await systemAdminAgent
        .post(
          `${API}/system-admin/users/${systemRoleTarget.id}/hospitals/${hospitalId}/hospital-admin`,
        )
        .send({})
        .expect(201);
    });
    await expectOnlyRecipientChange(systemRoleTarget.id, async () => {
      await systemAdminAgent
        .delete(
          `${API}/system-admin/users/${systemRoleTarget.id}/hospitals/${hospitalId}/hospital-admin`,
        )
        .expect(200);
    });
    const rows = await prisma.userNotification.findMany({
      where: { userId: systemRoleTarget.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map(({ type }) => type)).toEqual([
      'role_added',
      'role_removed',
    ]);
  });

  it('includes changed field names only for admin profile and email changes', async () => {
    await expectOnlyRecipientChange(profileTarget.id, async () => {
      await hospitalAdminAgent
        .patch(`${API}/hospital-admin/users/${profileTarget.id}`)
        .send({
          firstName: 'UpdatedProfileName',
          emailAtThisHospital: `updated-${randomUUID()}@notifications.test`,
        })
        .expect(200);
    });
    const row = await prisma.userNotification.findFirstOrThrow({
      where: { userId: profileTarget.id },
    });
    expect(row.type).toBe('profile_changed');
    expect(row.payload).toMatchObject({
      fields: ['firstName', 'emailAtThisHospital'],
    });
    const serialized = JSON.stringify(row.payload);
    expect(serialized).not.toContain('UpdatedProfileName');
    expect(serialized).not.toContain(profileTarget.email);
  });

  it('notifies once on account disable and re-enable, in-app even when forced', async () => {
    await expectOnlyRecipientChange(statusTarget.id, async () => {
      await systemAdminAgent
        .post(`${API}/system-admin/users/${statusTarget.id}/disable`)
        .expect(201);
    });
    await expectOnlyRecipientChange(statusTarget.id, async () => {
      await systemAdminAgent
        .post(`${API}/system-admin/users/${statusTarget.id}/enable`)
        .expect(201);
    });
    const rows = await prisma.userNotification.findMany({
      where: { userId: statusTarget.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map(({ type }) => type)).toEqual([
      'account_disabled',
      'account_enabled',
    ]);
    expect((rows[0]?.payload as { inAppEnabled?: boolean }).inAppEnabled).toBe(
      true,
    );
    expect(rows[0]?.emailedAt).toBeNull();
    expect(rows[1]?.emailedAt).not.toBeNull();
    expect(sendNotification).toHaveBeenCalled();
  });

  it('notifies note authors about edits/deletes without note content', async () => {
    await expectOnlyRecipientChange(noteAuthor.id, async () => {
      await noteEditorAgent
        .patch(`${API}/notes/${noteId}`)
        .send({ text: 'updated clinical note text denylist' })
        .expect(200);
    });
    await expectOnlyRecipientChange(noteAuthor.id, async () => {
      await noteEditorAgent
        .delete(`${API}/notes/${noteId}`)
        .send({ reason: 'clinical note text denylist' })
        .expect(200);
    });
    const rows = await prisma.userNotification.findMany({
      where: { userId: noteAuthor.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map(({ type }) => type)).toEqual([
      'note_edited',
      'note_deleted',
    ]);
    expect(rows[0]?.payload).toMatchObject({
      actorName: 'note-editor NotificationTest',
    });
    expect(sendNotification.mock.calls.map(([email]) => email.body)).toContain(
      'a note you wrote was edited by note-editor NotificationTest',
    );
  });

  it('supports unread filtering, cursor paging, read, read-all, and per-user 404s', async () => {
    const pageResponse = await roleTargetAgent
      .get(`${API}/me/notifications?unread=true&limit=1`)
      .expect(200);
    const page = bodyAs<NotificationListResponse>(pageResponse);
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeTruthy();
    const notification = page.items[0];
    if (!notification) throw new Error('Expected one unread notification');
    expect(notification).toMatchObject({
      type: 'role_removed',
      title: 'Hospital role removed',
      hospitalName,
      readAt: null,
    });
    expect(notification.body).toContain(hospitalName);
    expect(notification.createdAt).toBeTruthy();

    const countBeforeResponse = await roleTargetAgent
      .get(`${API}/me/notifications/unread-count`)
      .expect(200);
    const countBefore = bodyAs<{ count: number }>(countBeforeResponse);
    expect(countBefore.count).toBe(2);
    await roleTargetAgent
      .post(`${API}/me/notifications/${notification.id}/read`)
      .expect(201);
    const countAfterReadResponse = await roleTargetAgent
      .get(`${API}/me/notifications/unread-count`)
      .expect(200);
    const countAfterRead = bodyAs<{ count: number }>(countAfterReadResponse);
    expect(countAfterRead.count).toBe(1);

    await inboxOtherAgent
      .post(`${API}/me/notifications/${notification.id}/read`)
      .expect(404);
    const readAllResponse = await roleTargetAgent
      .post(`${API}/me/notifications/read-all`)
      .expect(201);
    const readAll = bodyAs<{ updatedCount: number }>(readAllResponse);
    expect(readAll.updatedCount).toBe(1);
    const countAfterAllResponse = await roleTargetAgent
      .get(`${API}/me/notifications/unread-count`)
      .expect(200);
    const countAfterAll = bodyAs<{ count: number }>(countAfterAllResponse);
    expect(countAfterAll.count).toBe(0);
  });

  it('rolls back the role change and notification when their transaction fails', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        const membership = await tx.hospitalMembership.findUniqueOrThrow({
          where: {
            userId_hospitalId: {
              userId: rollbackTarget.id,
              hospitalId,
            },
          },
          select: { id: true },
        });
        await tx.membershipRole.create({
          data: {
            membershipId: membership.id,
            role: 'hospital_staff',
            grantedBy: hospitalAdmin.id,
          },
        });
        await notificationService.roleChanged(tx, {
          userId: rollbackTarget.id,
          hospitalId,
          role: 'hospital_staff',
          action: 'added',
          actorId: hospitalAdmin.id,
          actorRole: 'hospital_admin',
        });
        throw new Error('forced transaction failure');
      }),
    ).rejects.toThrow('forced transaction failure');

    expect(
      await prisma.membershipRole.count({
        where: {
          membership: { userId: rollbackTarget.id },
          role: 'hospital_staff',
          revokedAt: null,
        },
      }),
    ).toBe(0);
    expect(
      await prisma.userNotification.count({
        where: { userId: rollbackTarget.id },
      }),
    ).toBe(0);
  });

  it('keeps a successful change and empty emailedAt when EmailService throws', async () => {
    sendNotification.mockRejectedValueOnce(
      new Error('SMTP includes private data'),
    );
    await expectOnlyRecipientChange(emailFailureTarget.id, async () => {
      await hospitalAdminAgent
        .post(`${API}/hospital-admin/users/${emailFailureTarget.id}/roles`)
        .send({ role: 'hospital_staff' })
        .expect(201);
    });
    expect(
      await prisma.membershipRole.count({
        where: {
          membership: { userId: emailFailureTarget.id },
          role: 'hospital_staff',
          revokedAt: null,
        },
      }),
    ).toBe(1);
    const row = await prisma.userNotification.findFirstOrThrow({
      where: { userId: emailFailureTarget.id },
    });
    expect(row.emailedAt).toBeNull();
  });

  it('honors in-app opt-out while delivering email and records email success', async () => {
    const sentBefore = sendNotification.mock.calls.length;
    await expectOnlyRecipientChange(inAppOptOutTarget.id, async () => {
      await hospitalAdminAgent
        .post(`${API}/hospital-admin/users/${inAppOptOutTarget.id}/roles`)
        .send({ role: 'hospital_staff' })
        .expect(201);
    });
    expect(sendNotification).toHaveBeenCalledTimes(sentBefore + 1);
    const row = await prisma.userNotification.findFirstOrThrow({
      where: { userId: inAppOptOutTarget.id },
    });
    expect(row.emailedAt).not.toBeNull();
    expect((row.payload as { inAppEnabled?: boolean }).inAppEnabled).toBe(
      false,
    );
    const inboxResponse = await inAppOptOutAgent
      .get(`${API}/me/notifications`)
      .expect(200);
    const inbox = bodyAs<NotificationListResponse>(inboxResponse);
    expect(inbox.items).not.toContainEqual(
      expect.objectContaining({ id: row.id }),
    );
  });

  it('keeps every stored payload and sent email free of clinical denylist values', async () => {
    const rows = await prisma.userNotification.findMany({
      where: { userId: { in: [...users.keys()] } },
      select: { type: true, payload: true },
    });
    const serialized = JSON.stringify({
      payloads: rows.map(({ payload }) => payload),
      content: rows.map(({ type, payload }) =>
        notificationContent(type, payload),
      ),
      emails: sendNotification.mock.calls.map(([email]) => ({
        subject: email.subject,
        body: email.body,
      })),
    }).toLowerCase();
    for (const forbidden of [
      'patientnamedenylist',
      'clinicaltestpatient',
      patientHn.toLowerCase(),
      'clinical note text denylist',
      'updated clinical note text denylist',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });
});
