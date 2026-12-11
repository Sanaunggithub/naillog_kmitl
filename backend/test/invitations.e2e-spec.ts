import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuditAction } from '../src/audit/audit.constants';
import { EmailService, InvitationEmail } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const invitationsSent: InvitationEmail[] = [];

describe('Invitations (BR-15, FR-INV-09; real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let systemAdminAgent: ReturnType<typeof request.agent>;
  let hospitalAdminAgent: ReturnType<typeof request.agent>;
  let doctorAgent: ReturnType<typeof request.agent>;
  let systemAdminId: string;
  let hospitalAdminId: string;
  let doctorId: string;
  let hospitalA: string;
  let hospitalB: string;
  const createdSessionIds: string[] = [];
  const createdEmails = new Set<string>();

  const newEmail = (): string => {
    const email = `invite-${randomUUID()}@naillog.test`;
    createdEmails.add(email);
    return email;
  };

  async function createInvitation(
    agent: ReturnType<typeof request.agent>,
    endpoint: string,
    body: object,
  ): Promise<{ id: string; email: string }> {
    const response = await agent
      .post(`${API}/${endpoint}`)
      .send(body)
      .expect(201);
    return response.body as { id: string; email: string };
  }

  beforeAll(async () => {
    const emailMock = {
      sendInvitation: (input: InvitationEmail) => {
        invitationsSent.push(input);
        return Promise.resolve();
      },
    };
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .overrideProvider(EmailService)
      .useValue(emailMock)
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

    const seededEmails = await prisma.userEmailAddress.findMany({
      where: {
        email: {
          in: [
            'sysadmin@naillog.test',
            'admin-a@naillog.test',
            'doctor-a@naillog.test',
          ],
        },
      },
      select: { email: true, userId: true },
    });
    const users = new Map(
      seededEmails.map(({ email, userId }) => [email, userId]),
    );
    systemAdminId = users.get('sysadmin@naillog.test')!;
    hospitalAdminId = users.get('admin-a@naillog.test')!;
    doctorId = users.get('doctor-a@naillog.test')!;
    const hospitals = await prisma.hospital.findMany({
      where: { nameEn: { in: ['Naillog Hospital A', 'Naillog Hospital B'] } },
      select: { id: true, nameEn: true },
    });
    hospitalA = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital A',
    )!.id;
    hospitalB = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital B',
    )!.id;
    if (
      !systemAdminId ||
      !hospitalAdminId ||
      !doctorId ||
      !hospitalA ||
      !hospitalB
    ) {
      throw new Error(
        'Seed the dedicated TEST_DATABASE_URL before running invitation tests',
      );
    }

    const jwt = app.get(JwtService);
    const createAgent = async (
      userId: string,
      authInterface: 'system_admin_web' | 'hospital_admin_web' | 'app',
      hospitalId: string | null,
      role: 'system_admin' | 'hospital_admin' | 'doctor',
    ) => {
      const sessionId = randomUUID();
      const refreshTokenHash = createHash('sha256')
        .update(randomUUID())
        .digest('hex');
      const now = new Date();
      await prisma.userSession.create({
        data: {
          id: sessionId,
          userId,
          interface: authInterface,
          refreshTokenHash,
          keepLoggedIn: true,
          currentHospitalId: hospitalId,
          currentRole: authInterface === 'system_admin_web' ? null : role,
          createdAt: now,
          lastActiveAt: now,
          expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
        },
      });
      createdSessionIds.push(sessionId);
      const accessToken = await jwt.signAsync({
        sub: userId,
        sid: sessionId,
      });
      const agent = request.agent(app.getHttpServer());
      agent.jar.setCookie(
        `naillog_access_token=${accessToken}; Path=/; HttpOnly`,
        '127.0.0.1',
        '/',
      );
      return agent;
    };
    systemAdminAgent = await createAgent(
      systemAdminId,
      'system_admin_web',
      null,
      'system_admin',
    );
    hospitalAdminAgent = await createAgent(
      hospitalAdminId,
      'hospital_admin_web',
      hospitalA,
      'hospital_admin',
    );
    doctorAgent = await createAgent(doctorId, 'app', hospitalA, 'doctor');
  });

  afterAll(async () => {
    if (prisma && createdEmails.size) {
      await prisma.invitation.deleteMany({
        where: { email: { in: [...createdEmails] } },
      });
    }
    if (prisma && createdSessionIds.length) {
      await prisma.userSession.deleteMany({
        where: { id: { in: createdSessionIds } },
      });
    }
    await app?.close();
  });

  it('enforces interface, role, and current-hospital-only authorization', async () => {
    await systemAdminAgent
      .post(`${API}/hospital-admin/invitations`)
      .send({ email: newEmail(), roles: ['doctor'] })
      .expect(403);
    await hospitalAdminAgent
      .post(`${API}/system-admin/invitations`)
      .send({
        email: newEmail(),
        roles: ['hospital_admin'],
        hospitalId: hospitalA,
      })
      .expect(403);
    await doctorAgent
      .post(`${API}/hospital-admin/invitations`)
      .send({ email: newEmail(), roles: ['doctor'] })
      .expect(403);

    await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations`)
      .send({
        email: newEmail(),
        hospitalId: hospitalB,
        roles: ['doctor'],
      })
      .expect(400);
    await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations`)
      .send({ email: newEmail(), roles: ['system_admin'] })
      .expect(400);
  });

  it('creates valid invitations for both system-admin scopes and stores only SHA-256 token hashes', async () => {
    const hospitalEmail = newEmail();
    const hospitalInvitation = await createInvitation(
      systemAdminAgent,
      'system-admin/invitations',
      {
        email: hospitalEmail,
        hospitalId: hospitalA,
        roles: ['hospital_admin'],
      },
    );
    const systemEmail = newEmail();
    const systemInvitation = await createInvitation(
      systemAdminAgent,
      'system-admin/invitations',
      { email: systemEmail, roles: ['system_admin'] },
    );
    const systemSender = await prisma.user.findUniqueOrThrow({
      where: { id: systemAdminId },
      select: { firstName: true, lastName: true },
    });
    const systemEmailSent = invitationsSent.find(
      ({ email }) => email === systemEmail,
    )!;
    expect(systemEmailSent).toMatchObject({
      senderName: `${systemSender.firstName} ${systemSender.lastName}`,
      roles: ['system_admin'],
      hospitalName: null,
    });

    for (const [created, expectedHospitalId] of [
      [hospitalInvitation, hospitalA],
      [systemInvitation, null],
    ] as const) {
      const email = invitationsSent.find(
        ({ email: sentEmail }) => sentEmail === created.email,
      )!;
      const token = new URL(email.invitationLink).searchParams.get('token')!;
      const row = await prisma.invitation.findUniqueOrThrow({
        where: { id: created.id },
        include: { roles: true },
      });
      expect(row.tokenHash).toBe(
        createHash('sha256').update(token).digest('hex'),
      );
      expect(row.tokenHash).not.toBe(token);
      expect(row.hospitalId).toBe(expectedHospitalId);
      expect(row.roles.map(({ role }) => role)).toEqual(
        expectedHospitalId ? ['hospital_admin'] : ['system_admin'],
      );
      expect(
        await prisma.auditLog.count({
          where: { itemId: created.id, action: AuditAction.INVITATION_SENT },
        }),
      ).toBe(1);
    }

    await systemAdminAgent
      .post(`${API}/system-admin/invitations/${systemInvitation.id}/resend`)
      .expect(201);
    await systemAdminAgent
      .post(`${API}/system-admin/invitations/${systemInvitation.id}/revoke`)
      .expect(201);
    expect(
      await prisma.auditLog.count({
        where: {
          itemId: systemInvitation.id,
          action: AuditAction.INVITATION_RESENT,
        },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: {
          itemId: systemInvitation.id,
          action: AuditAction.INVITATION_REVOKED,
        },
      }),
    ).toBe(1);
  });

  it('returns the FR-INV-09 conflicts without modifying existing users', async () => {
    const alreadyHasRoleEmail = 'doctor-a@naillog.test';
    const alreadyMemberEmail = 'admin-a@naillog.test';

    const alreadyHasRoleResponse = await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations`)
      .send({ email: alreadyHasRoleEmail, roles: ['doctor'] })
      .expect(409);
    expect((alreadyHasRoleResponse.body as { code: string }).code).toBe(
      'ALREADY_HAS_ROLES',
    );
    const alreadyMemberResponse = await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations`)
      .send({ email: alreadyMemberEmail, roles: ['hospital_staff'] })
      .expect(409);
    expect((alreadyMemberResponse.body as { code: string }).code).toBe(
      'ALREADY_MEMBER',
    );
  });

  it('replaces an existing pending invitation and audits the revocation and send', async () => {
    const email = newEmail();
    const first = await createInvitation(
      hospitalAdminAgent,
      'hospital-admin/invitations',
      {
        email,
        roles: ['doctor'],
      },
    );
    const second = await createInvitation(
      hospitalAdminAgent,
      'hospital-admin/invitations',
      {
        email,
        roles: ['hospital_staff'],
      },
    );
    const [oldRow, newRow] = await Promise.all([
      prisma.invitation.findUniqueOrThrow({ where: { id: first.id } }),
      prisma.invitation.findUniqueOrThrow({ where: { id: second.id } }),
    ]);
    expect(oldRow.status).toBe('revoked');
    expect(newRow.status).toBe('pending');
    const replacementAudit = await prisma.auditLog.findMany({
      where: {
        itemId: { in: [first.id, second.id] },
        action: {
          in: [AuditAction.INVITATION_REVOKED, AuditAction.INVITATION_SENT],
        },
      },
      select: { itemId: true, action: true },
    });
    expect(replacementAudit).toEqual(
      expect.arrayContaining([
        { itemId: first.id, action: AuditAction.INVITATION_REVOKED },
        { itemId: second.id, action: AuditAction.INVITATION_SENT },
      ]),
    );
  });

  it('resends with a new token, rejects the old hash, and audits each action', async () => {
    const { id, email } = await createInvitation(
      hospitalAdminAgent,
      'hospital-admin/invitations',
      {
        email: newEmail(),
        roles: ['doctor', 'hospital_staff'],
        message: 'Welcome',
      },
    );
    const original = invitationsSent.findLast(
      (invitation) => invitation.email === email,
    )!;
    const sender = await prisma.user.findUniqueOrThrow({
      where: { id: hospitalAdminId },
      select: { firstName: true, lastName: true },
    });
    expect(original).toMatchObject({
      senderName: `${sender.firstName} ${sender.lastName}`,
      hospitalName: 'Naillog Hospital A',
      roles: expect.arrayContaining(['doctor', 'hospital_staff']) as string[],
      message: 'Welcome',
    });
    const oldToken = new URL(original.invitationLink).searchParams.get(
      'token',
    )!;
    const oldHash = createHash('sha256').update(oldToken).digest('hex');
    const response = await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations/${id}/resend`)
      .expect(201);
    const resent = invitationsSent.findLast(
      (invitation) => invitation.email === email,
    )!;
    const newToken = new URL(resent.invitationLink).searchParams.get('token')!;
    expect(newToken).not.toBe(oldToken);
    expect(
      await prisma.invitation.findUnique({ where: { tokenHash: oldHash } }),
    ).toBeNull();
    expect((response.body as { status: string }).status).toBe('pending');
    expect(resent.message).toBe('Welcome');
    expect(resent.senderName).toBe(original.senderName);
    expect(resent.hospitalName).toBe(original.hospitalName);
    expect(resent.roles).toEqual(expect.arrayContaining(original.roles));
    expect(
      await prisma.auditLog.count({
        where: { itemId: id, action: AuditAction.INVITATION_SENT },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { itemId: id, action: AuditAction.INVITATION_RESENT },
      }),
    ).toBe(1);

    await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations/${id}/revoke`)
      .expect(201);
    expect(
      await prisma.invitation.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({ status: 'revoked' });
    expect(
      await prisma.auditLog.count({
        where: { itemId: id, action: AuditAction.INVITATION_REVOKED },
      }),
    ).toBe(1);
  });

  it('scopes hospital lists and invitation mutations to the current hospital', async () => {
    const inA = await createInvitation(
      hospitalAdminAgent,
      'hospital-admin/invitations',
      {
        email: newEmail(),
        roles: ['doctor'],
      },
    );
    const inB = await createInvitation(
      systemAdminAgent,
      'system-admin/invitations',
      {
        email: newEmail(),
        hospitalId: hospitalB,
        roles: ['hospital_admin'],
      },
    );
    const hospitalList = await hospitalAdminAgent
      .get(`${API}/hospital-admin/invitations`)
      .expect(200);
    const hospitalIds = (
      hospitalList.body as { items: Array<{ id: string }> }
    ).items.map((item: { id: string }) => item.id);
    expect(hospitalIds).toContain(inA.id);
    expect(hospitalIds).not.toContain(inB.id);

    const systemList = await systemAdminAgent
      .get(`${API}/system-admin/invitations?limit=1`)
      .expect(200);
    const systemListBody = systemList.body as {
      items: Array<{ id: string }>;
      nextCursor: string | null;
    };
    expect(systemListBody.items).toHaveLength(1);
    expect(systemListBody.nextCursor).toBeTruthy();

    await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations/${inB.id}/resend`)
      .expect(404);
    await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations/${inB.id}/revoke`)
      .expect(404);
  });

  it('does not allow resending or revoking a revoked invitation', async () => {
    const { id } = await createInvitation(
      hospitalAdminAgent,
      'hospital-admin/invitations',
      { email: newEmail(), roles: ['doctor'] },
    );
    await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations/${id}/revoke`)
      .expect(201);
    const response = await hospitalAdminAgent
      .post(`${API}/hospital-admin/invitations/${id}/resend`)
      .expect(409);
    expect((response.body as { code: string }).code).toBe(
      'INVITATION_NOT_PENDING',
    );
  });
});
