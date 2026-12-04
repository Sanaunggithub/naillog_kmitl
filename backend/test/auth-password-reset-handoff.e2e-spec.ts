import { VersioningType, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AuditAction } from '../src/audit/audit.constants';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { AuthService } from '../src/auth/auth.service';
import { AppModule } from '../src/app.module';
import { EmailService } from '../src/email/email.service';
import { PrismaService } from '../src/prisma/prisma.service';

const API = '/api/v1/auth';
const ORIGINAL_PASSWORD = 'Password123';
const IDENTITY_KEY = process.env.NATIONAL_ID_HASH_KEY!;
const INVALID_RESET_MESSAGE = 'The password reset link is invalid or expired';
const INVALID_HANDOFF_MESSAGE = 'The handoff code is invalid or expired';
const RESET_RESPONSE = {
  message:
    'If an account matches the identifier, password reset instructions will be sent.',
};

type Browser = ReturnType<typeof request.agent>;

interface TestUser {
  id: string;
  email: string;
  secondEmail?: string;
  identityDocument: string;
  medicalLicense: string;
}

describe('Password reset and hospital-admin handoff (e2e; FR-CTX-05)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let auth: AuthService;
  let email: EmailService;
  let primary: TestUser;
  let doctorOnly: TestUser;
  let disabled: TestUser;
  let hospitalId: string;
  let primaryEmailAddressId: string;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const rawResetTokens: string[] = [];
  let primaryPassword = ORIGINAL_PASSWORD;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: '1',
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    app.set('trust proxy', true);
    await app.init();
    prisma = app.get(PrismaService);
    auth = app.get(AuthService);
    email = app.get(EmailService);

    primary = await createUser('primary');
    primary.secondEmail = `${primary.email.split('@')[0]}-second@naillog.test`;
    const secondAddress = await prisma.userEmailAddress.create({
      data: { userId: primary.id, email: primary.secondEmail },
      select: { id: true },
    });
    primaryEmailAddressId = secondAddress.id;

    hospitalId = (
      await prisma.hospital.create({
        data: {
          nameEn: `Auth reset handoff ${randomUUID()}`,
          address: 'Test address',
          phoneNumber: '+6621234567',
          createdBy: primary.id,
        },
        select: { id: true },
      })
    ).id;
    await addMembership(primary, primaryEmailAddressId, [
      'doctor',
      'hospital_admin',
    ]);

    doctorOnly = await createUser('doctor');
    const doctorAddress = await prisma.userEmailAddress.findFirstOrThrow({
      where: { userId: doctorOnly.id },
      select: { id: true },
    });
    await addMembership(doctorOnly, doctorAddress.id, ['doctor']);

    disabled = await createUser('disabled', 'disabled');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    if (prisma && userIds.length) {
      await prisma.passwordResetToken.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.loginAttempt.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.membershipRole.deleteMany({
        where: { id: { in: roleIds } },
      });
      await prisma.hospitalMembership.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userEmailAddress.deleteMany({
        where: { userId: { in: userIds } },
      });
      if (hospitalId) {
        await prisma.hospital.deleteMany({ where: { id: hospitalId } });
      }
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app?.close();
  });

  it('returns one generic response for active, unknown, and disabled identifiers despite SMTP failure', async () => {
    const sendReset = jest
      .spyOn(email, 'sendPasswordReset')
      .mockRejectedValue(new Error('SMTP failure'));
    const ip = uniqueIp();
    const unknownIdentifier = `unknown-${randomUUID()}@naillog.test`;
    const activeResponse = await forgot(primary.email, ip).expect(200);
    const unknownResponse = await forgot(unknownIdentifier, ip).expect(200);
    const disabledResponse = await forgot(disabled.email, ip).expect(200);

    expect(activeResponse.body).toEqual(RESET_RESPONSE);
    expect(unknownResponse.body).toEqual(activeResponse.body);
    expect(disabledResponse.body).toEqual(activeResponse.body);
    expect(sendReset).toHaveBeenCalledTimes(1);
    expect(sendReset.mock.calls[0][0].email).toBe(primary.email);
    rawResetTokens.push(
      new URL(sendReset.mock.calls[0][0].resetLink).searchParams.get('token')!,
    );
    expect(
      await prisma.passwordResetToken.count({
        where: { userId: disabled.id },
      }),
    ).toBe(0);

    const requestAudits = await prisma.auditLog.findMany({
      where: {
        ipAddress: ip,
        action: AuditAction.PASSWORD_RESET_REQUESTED,
      },
      select: { changes: true },
    });
    expect(requestAudits).toHaveLength(3);
    const serializedRequestAudits = JSON.stringify(requestAudits);
    expect(serializedRequestAudits).not.toContain(primary.email);
    expect(serializedRequestAudits).not.toContain(unknownIdentifier);
    expect(serializedRequestAudits).not.toContain(disabled.email);
  });

  it('hash-compares identity and license identifiers and sends only to active account addresses', async () => {
    const sendReset = jest
      .spyOn(email, 'sendPasswordReset')
      .mockResolvedValue(undefined);
    const ip = uniqueIp();
    const previousTokenIds = (
      await prisma.passwordResetToken.findMany({
        where: { userId: primary.id },
        select: { id: true },
      })
    ).map(({ id }) => id);

    await forgot(primary.identityDocument, ip).expect(200);
    await forgot(primary.medicalLicense, ip).expect(200);

    const sentTo = sendReset.mock.calls.map(([delivery]) => delivery.email);
    expect(sentTo).toHaveLength(4);
    expect(sentTo).toEqual(
      expect.arrayContaining([
        primary.email,
        primary.secondEmail,
        primary.email,
        primary.secondEmail,
      ]),
    );
    rawResetTokens.push(
      ...sendReset.mock.calls.map(([delivery]) =>
        new URL(delivery.resetLink).searchParams.get('token')!,
      ),
    );

    const tokenRows = await prisma.passwordResetToken.findMany({
      where: { userId: primary.id, id: { notIn: previousTokenIds } },
      select: { tokenHash: true, sentTo: true },
    });
    expect(tokenRows).toHaveLength(4);
    expect(
      tokenRows.every(({ tokenHash }) => /^[0-9a-f]{64}$/.test(tokenHash)),
    ).toBe(true);
    expect(tokenRows.map(({ sentTo: address }) => address)).toEqual(
      expect.arrayContaining([primary.email, primary.secondEmail]),
    );
  });

  it('resets once, revokes sessions, clears lockout, and rejects expired or reused links', async () => {
    const firstAgent = request.agent(app.getHttpServer());
    const secondAgent = request.agent(app.getHttpServer());
    await loginApp(firstAgent, primary, primaryPassword);
    await loginApp(secondAgent, primary, primaryPassword);
    const sessionIdsBefore = (
      await prisma.userSession.findMany({
        where: { userId: primary.id, revokedAt: null },
        select: { id: true },
      })
    ).map(({ id }) => id);
    expect(sessionIdsBefore.length).toBeGreaterThanOrEqual(2);

    jest.spyOn(email, 'sendLoginLockoutNotice').mockResolvedValue(undefined);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post(`${API}/app/login`)
        .send({ identifier: primary.email, password: 'WrongPassword1' })
        .expect(401);
    }

    const sendReset = jest
      .spyOn(email, 'sendPasswordReset')
      .mockResolvedValue(undefined);
    await forgot(primary.email, uniqueIp()).expect(200);
    expect(sendReset).toHaveBeenCalledTimes(1);
    const token = new URL(
      sendReset.mock.calls[0][0].resetLink,
    ).searchParams.get('token')!;
    rawResetTokens.push(token);
    const newPassword = 'ChangedPassword456';

    await request(app.getHttpServer())
      .post(`${API}/reset-password`)
      .send({ token, newPassword })
      .expect(200, { success: true });
    primaryPassword = newPassword;

    const revokedSessions = await prisma.userSession.findMany({
      where: { id: { in: sessionIdsBefore } },
      select: { revokedAt: true },
    });
    expect(revokedSessions).toHaveLength(sessionIdsBefore.length);
    expect(revokedSessions.every(({ revokedAt }) => revokedAt !== null)).toBe(
      true,
    );
    await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: primary.email, password: ORIGINAL_PASSWORD })
      .expect(401);
    await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: primary.email, password: newPassword })
      .expect(200);

    const reused = await request(app.getHttpServer())
      .post(`${API}/reset-password`)
      .send({ token, newPassword: 'AnotherPassword789' })
      .expect(400);
    expect((reused.body as { message: string }).message).toBe(
      INVALID_RESET_MESSAGE,
    );

    await forgot(primary.email, uniqueIp()).expect(200);
    const expiredToken = new URL(
      sendReset.mock.calls[1][0].resetLink,
    ).searchParams.get('token')!;
    rawResetTokens.push(expiredToken);
    await prisma.passwordResetToken.update({
      where: {
        tokenHash: createHash('sha256').update(expiredToken).digest('hex'),
      },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await request(app.getHttpServer())
      .post(`${API}/reset-password`)
      .send({ token: expiredToken, newPassword: 'AnotherPassword789' })
      .expect(400);
    expect((expired.body as { message: string }).message).toBe(
      INVALID_RESET_MESSAGE,
    );

    const resetAudits = await prisma.auditLog.findMany({
      where: {
        userId: primary.id,
        action: {
          in: [
            AuditAction.PASSWORD_RESET_REQUESTED,
            AuditAction.PASSWORD_RESET,
          ],
        },
      },
      select: { action: true, changes: true },
    });
    const serializedAudits = JSON.stringify(resetAudits);
    expect(serializedAudits).not.toContain(primary.email);
    expect(serializedAudits).not.toContain(primary.identityDocument);
    expect(
      rawResetTokens.every((rawToken) => !serializedAudits.includes(rawToken)),
    ).toBe(true);
    const requestAudits = resetAudits.filter(
      ({ action }) => action === AuditAction.PASSWORD_RESET_REQUESTED,
    );
    expect(
      requestAudits.every((entry) => {
        const changes = entry.changes as { identifierHash?: string } | null;
        return (
          Object.keys(changes ?? {}).length === 1 &&
          /^[0-9a-f]{64}$/.test(changes?.identifierHash ?? '')
        );
      }),
    ).toBe(true);
  });

  it('allows app hospital admins to hand off, rejects doctors, and consumes or expires codes', async () => {
    const adminBrowser = request.agent(app.getHttpServer());
    await loginApp(adminBrowser, primary, primaryPassword);
    const handoff = await adminBrowser
      .post(`${API}/app/admin-handoff`)
      .expect(200);
    const handoffUrl = new URL(
      (handoff.body as { handoffUrl: string }).handoffUrl,
    );
    expect(handoffUrl.origin).toBe('http://localhost:3000');
    expect(handoffUrl.pathname).toBe('/admin');
    const code = handoffUrl.searchParams.get('code')!;

    const exchange = await adminBrowser
      .post(`${API}/hospital-admin/handoff-exchange`)
      .send({ code })
      .expect(200, { success: true });
    expect(exchange.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringContaining('naillog_access_token='),
        expect.stringContaining('naillog_refresh_token='),
      ]),
    );
    expect(
      (await adminBrowser.get(`${API}/me`).expect(200)).body,
    ).toMatchObject({
      interface: 'hospital_admin_web',
      hospital: { id: hospitalId },
      role: 'hospital_admin',
    });

    const reused = await request(app.getHttpServer())
      .post(`${API}/hospital-admin/handoff-exchange`)
      .send({ code })
      .expect(401);
    expect((reused.body as { message: string }).message).toBe(
      INVALID_HANDOFF_MESSAGE,
    );

    const doctorBrowser = request.agent(app.getHttpServer());
    await loginApp(doctorBrowser, doctorOnly, ORIGINAL_PASSWORD);
    await doctorBrowser.post(`${API}/app/admin-handoff`).expect(403);

    const expiredBrowser = request.agent(app.getHttpServer());
    await loginApp(expiredBrowser, primary, primaryPassword);
    const expiring = await expiredBrowser
      .post(`${API}/app/admin-handoff`)
      .expect(200);
    const expiringCode = new URL(
      (expiring.body as { handoffUrl: string }).handoffUrl,
    ).searchParams.get('code')!;
    const storedCodes = Reflect.get(auth, 'handoffCodes') as Map<
      string,
      { expiresAt: Date }
    >;
    const codeHash = createHash('sha256').update(expiringCode).digest('hex');
    const storedCode = storedCodes.get(codeHash);
    if (!storedCode) throw new Error('Expected hashed handoff code in memory');
    storedCode.expiresAt = new Date(Date.now() - 1000);

    const expired = await request(app.getHttpServer())
      .post(`${API}/hospital-admin/handoff-exchange`)
      .send({ code: expiringCode })
      .expect(401);
    expect((expired.body as { message: string }).message).toBe(
      INVALID_HANDOFF_MESSAGE,
    );

    const handoffAudits = await prisma.auditLog.findMany({
      where: {
        userId: primary.id,
        action: {
          in: [
            AuditAction.ADMIN_HANDOFF_ISSUED,
            AuditAction.ADMIN_HANDOFF_EXCHANGED,
          ],
        },
      },
      select: { action: true, changes: true },
    });
    expect(JSON.stringify(handoffAudits)).not.toContain(code);
    expect(JSON.stringify(handoffAudits)).not.toContain(expiringCode);
    expect(handoffAudits.map(({ action }) => action)).toEqual(
      expect.arrayContaining([
        AuditAction.ADMIN_HANDOFF_ISSUED,
        AuditAction.ADMIN_HANDOFF_EXCHANGED,
      ]),
    );
  });

  async function createUser(
    label: string,
    status = 'active',
  ): Promise<TestUser> {
    const suffix = randomUUID();
    const emailAddress = `auth-reset-${label}-${suffix}@naillog.test`;
    const identityDocument = `RESET-ID-${suffix}`;
    const medicalLicense = `RL-${suffix.replaceAll('-', '').slice(0, 20)}`;
    const user = await prisma.user.create({
      data: {
        firstName: `Reset${label}`,
        lastName: 'Tester',
        passwordHash: await bcrypt.hash(ORIGINAL_PASSWORD, 4),
        identityDocumentType: 'thai_national_id',
        identityDocumentNumberHash: hashIdentityDocument(
          identityDocument,
          IDENTITY_KEY,
        ),
        medicalLicenseNumber: medicalLicense,
        status,
      },
      select: { id: true },
    });
    userIds.push(user.id);
    await prisma.userEmailAddress.create({
      data: { userId: user.id, email: emailAddress },
    });
    return {
      id: user.id,
      email: emailAddress,
      identityDocument,
      medicalLicense,
    };
  }

  async function addMembership(
    user: TestUser,
    emailAddressId: string,
    roles: string[],
  ): Promise<void> {
    const membership = await prisma.hospitalMembership.create({
      data: {
        userId: user.id,
        hospitalId,
        emailAddressId,
      },
      select: { id: true },
    });
    for (const role of roles) {
      const membershipRole = await prisma.membershipRole.create({
        data: {
          membershipId: membership.id,
          role,
          grantedBy: user.id,
        },
        select: { id: true },
      });
      roleIds.push(membershipRole.id);
    }
  }

  async function loginApp(
    browser: Browser,
    user: TestUser,
    password: string,
  ): Promise<void> {
    const login = await browser
      .post(`${API}/app/login`)
      .send({ identifier: user.email, password })
      .expect(200);
    const result = login.body as {
      requiresHospitalChoice: boolean;
      loginTicket?: string;
    };
    if (result.requiresHospitalChoice) {
      await browser
        .post(`${API}/select-hospital`)
        .send({ loginTicket: result.loginTicket, hospitalId })
        .expect(200);
    }
  }

  function forgot(identifier: string, ip: string) {
    return request(app.getHttpServer())
      .post(`${API}/forgot-password`)
      .set('x-forwarded-for', ip)
      .send({ identifier });
  }

  function uniqueIp(): string {
    const bytes = randomBytes(4);
    return `${10 + (bytes[0] % 200)}.${bytes[1]}.${bytes[2]}.${bytes[3]}`;
  }
});
