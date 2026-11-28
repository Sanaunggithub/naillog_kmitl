import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuditService } from '../src/audit/audit.service';
import { AuditAction } from '../src/audit/audit.constants';
import { EmailService, LoginLockoutEmail } from '../src/email/email.service';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1/auth';
const PASSWORD = 'Password123';
const GENERIC_ERROR = 'The details you entered are incorrect';
const SWITCH_ERROR = 'You are not allowed to switch to this context';
const IDENTITY_KEY = process.env.NATIONAL_ID_HASH_KEY!;
const lockoutEmails: LoginLockoutEmail[] = [];
let rejectLockoutEmails = false;

type Browser = ReturnType<typeof request.agent>;
type TestUser = { id: string; email: string };
type SetCookieResponse = {
  body: Record<string, unknown>;
  headers: { 'set-cookie'?: string[] };
};
type LoginChoiceResponse = {
  requiresHospitalChoice: boolean;
  loginTicket: string;
};
type ErrorResponse = { message: string };
type TestRole = 'doctor' | 'hospital_staff' | 'hospital_admin';

describe('Authentication context switching and lockout (real PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwt: JwtService;
  let user: TestUser = { id: '', email: '' };
  let emailAddressId: string;
  let hospitals: {
    first: string;
    second: string;
    unheld: string;
    softDeleted: string;
  } = { first: '', second: '', unheld: '', softDeleted: '' };
  const membershipRoleIds: string[] = [];
  const unknownIdentifiers: string[] = [];

  async function createHospital(name: string): Promise<string> {
    const hospital = await prisma.hospital.create({
      data: {
        nameEn: `${name}-${randomUUID()}`,
        address: 'Test address',
        phoneNumber: '+6621234567',
        createdBy: user.id,
      },
      select: { id: true },
    });
    return hospital.id;
  }

  async function addMembership(
    hospitalId: string,
    roles: TestRole[],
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
      membershipRoleIds.push(membershipRole.id);
    }
  }

  async function loginAppAtFirstHospital(agent: Browser): Promise<string> {
    const login = await agent
      .post(`${API}/app/login`)
      .send({ identifier: user.email, password: PASSWORD })
      .expect(200);
    const choice = login.body as LoginChoiceResponse;
    expect(choice.requiresHospitalChoice).toBe(true);

    const selected = await agent
      .post(`${API}/select-hospital`)
      .send({ loginTicket: choice.loginTicket, hospitalId: hospitals.first })
      .expect(200);
    const accessCookie = cookie(selected, 'naillog_access_token');
    const token = accessCookie.slice('naillog_access_token='.length);
    const claims = await jwt.verifyAsync<{ sid: string }>(token);
    return claims.sid;
  }

  async function loginHospitalAdminAtFirstHospital(agent: Browser) {
    const login = await agent
      .post(`${API}/hospital-admin/login`)
      .send({ identifier: user.email, password: PASSWORD })
      .expect(200);
    const choice = login.body as LoginChoiceResponse;
    expect(choice.requiresHospitalChoice).toBe(true);
    await agent
      .post(`${API}/select-hospital`)
      .send({ loginTicket: choice.loginTicket, hospitalId: hospitals.first })
      .expect(200);
  }

  async function loginFailure(
    agent: Browser,
    endpoint: string,
    identifier = user.email,
  ) {
    const response = await agent
      .post(`${API}/${endpoint}`)
      .send({ identifier, password: 'WrongPassword1' })
      .expect(401);
    expect((response.body as ErrorResponse).message).toBe(GENERIC_ERROR);
  }

  async function loginSuccess(agent: Browser, endpoint = 'app/login') {
    return agent
      .post(`${API}/${endpoint}`)
      .send({ identifier: user.email, password: PASSWORD })
      .expect(200);
  }

  async function resetUserLockout(agent: Browser): Promise<void> {
    await prisma.loginAttempt.updateMany({
      where: { userId: user.id },
      data: { attemptedAt: new Date(Date.now() - 16 * 60 * 1000) },
    });
    await loginSuccess(agent);
  }

  beforeAll(async () => {
    lockoutEmails.length = 0;
    rejectLockoutEmails = false;
    const emailMock = {
      sendInvitation: jest.fn().mockResolvedValue(undefined),
      sendLoginLockoutNotice: (input: LoginLockoutEmail) => {
        lockoutEmails.push(input);
        if (rejectLockoutEmails) {
          return Promise.reject(
            new Error(
              `SMTP error for ${input.email}; token=private-test-value`,
            ),
          );
        }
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
    jwt = app.get(JwtService);

    const email = `auth-context-${randomUUID()}@naillog.test`;
    const createdUser = await prisma.user.create({
      data: {
        firstName: 'AuthContext',
        lastName: 'Test',
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
      select: { id: true },
    });
    user = { id: createdUser.id, email };
    const primaryAddress = await prisma.userEmailAddress.create({
      data: { userId: user.id, email },
      select: { id: true },
    });
    emailAddressId = primaryAddress.id;
    await prisma.systemAdminGrant.create({
      data: {
        userId: user.id,
        emailAddressId,
        grantedBy: user.id,
      },
    });

    hospitals = {
      first: await createHospital('Auth context first'),
      second: await createHospital('Auth context second'),
      unheld: await createHospital('Auth context unheld'),
      softDeleted: await createHospital('Auth context deleted'),
    };
    await addMembership(hospitals.first, [
      'doctor',
      'hospital_staff',
      'hospital_admin',
    ]);
    await addMembership(hospitals.second, [
      'doctor',
      'hospital_staff',
      'hospital_admin',
    ]);
    await addMembership(hospitals.softDeleted, ['doctor']);
  });

  afterAll(async () => {
    if (prisma && user.id) {
      await prisma.userSession.deleteMany({ where: { userId: user.id } });
      await prisma.loginAttempt.deleteMany({
        where: {
          OR: [
            { userId: user.id },
            ...unknownIdentifiers.map((identifier) => ({
              identifierHash: hashIdentityDocument(identifier, IDENTITY_KEY),
            })),
          ],
        },
      });
      await prisma.membershipRole.deleteMany({
        where: { id: { in: membershipRoleIds } },
      });
      await prisma.hospitalMembership.deleteMany({
        where: { userId: user.id },
      });
      await prisma.systemAdminGrant.deleteMany({ where: { userId: user.id } });
      await prisma.userEmailAddress.deleteMany({ where: { userId: user.id } });
      await prisma.hospital.deleteMany({
        where: { id: { in: Object.values(hospitals ?? {}) } },
      });
      await prisma.user.delete({ where: { id: user.id } });
    }
    await app?.close();
  });

  it('switches hospital and role, immediately reflects them in /me, and audits both values (FR-AUTH-06, FR-CTX-06, BR-09)', async () => {
    const browser = request.agent(app.getHttpServer());
    const sessionId = await loginAppAtFirstHospital(browser);

    const hospitalSwitch = await browser
      .post(`${API}/switch-context`)
      .send({ hospitalId: hospitals.second })
      .expect(200);
    expect(hospitalSwitch.body).toMatchObject({
      interface: 'app',
      hospital: { id: hospitals.second },
      role: 'doctor',
    });
    expect(hospitalSwitch.body).toHaveProperty('user');
    expect(hospitalSwitch.body).toHaveProperty('hospitals');
    expect((await browser.get(`${API}/me`).expect(200)).body).toEqual(
      hospitalSwitch.body,
    );

    const roleSwitch = await browser
      .post(`${API}/switch-context`)
      .send({ role: 'hospital_staff' })
      .expect(200);
    expect(roleSwitch.body).toMatchObject({
      interface: 'app',
      hospital: { id: hospitals.second },
      role: 'hospital_staff',
    });
    expect((await browser.get(`${API}/me`).expect(200)).body).toEqual(
      roleSwitch.body,
    );

    const switchAudits = await prisma.auditLog.findMany({
      where: {
        userId: user.id,
        sessionId,
        action: {
          in: [AuditAction.SWITCHED_HOSPITAL, AuditAction.SWITCHED_ROLE],
        },
      },
      select: { action: true, changes: true },
      orderBy: { occurredAt: 'asc' },
    });
    expect(switchAudits.slice(-2)).toEqual([
      {
        action: AuditAction.SWITCHED_HOSPITAL,
        changes: {
          old: { hospitalId: hospitals.first, role: 'doctor' },
          new: { hospitalId: hospitals.second, role: 'doctor' },
        },
      },
      {
        action: AuditAction.SWITCHED_ROLE,
        changes: {
          old: { hospitalId: hospitals.second, role: 'doctor' },
          new: { hospitalId: hospitals.second, role: 'hospital_staff' },
        },
      },
    ]);
  });

  it('rejects unheld and interface-ineligible targets and blocks system-admin switching (FR-CTX-06)', async () => {
    const browser = request.agent(app.getHttpServer());
    await loginAppAtFirstHospital(browser);

    const missingHospital = await browser
      .post(`${API}/switch-context`)
      .send({ hospitalId: randomUUID() })
      .expect(403);
    const unheldHospital = await browser
      .post(`${API}/switch-context`)
      .send({ hospitalId: hospitals.unheld })
      .expect(403);
    expect((missingHospital.body as ErrorResponse).message).toBe(SWITCH_ERROR);
    expect((unheldHospital.body as ErrorResponse).message).toBe(SWITCH_ERROR);

    await browser
      .post(`${API}/switch-context`)
      .send({ role: 'nurse' })
      .expect(403, {
        statusCode: 403,
        message: SWITCH_ERROR,
        error: 'Forbidden',
      });
    await browser
      .post(`${API}/switch-context`)
      .send({ role: 'hospital_admin' })
      .expect(403, {
        statusCode: 403,
        message: SWITCH_ERROR,
        error: 'Forbidden',
      });

    await prisma.hospital.update({
      where: { id: hospitals.softDeleted },
      data: {
        status: 'deleted',
        deletedAt: new Date(),
        deletedBy: user.id,
      },
    });
    await browser
      .post(`${API}/switch-context`)
      .send({ hospitalId: hospitals.softDeleted })
      .expect(403, {
        statusCode: 403,
        message: SWITCH_ERROR,
        error: 'Forbidden',
      });

    const adminBrowser = request.agent(app.getHttpServer());
    await loginHospitalAdminAtFirstHospital(adminBrowser);
    await adminBrowser
      .post(`${API}/switch-context`)
      .send({ role: 'doctor' })
      .expect(403, {
        statusCode: 403,
        message: SWITCH_ERROR,
        error: 'Forbidden',
      });

    const systemBrowser = request.agent(app.getHttpServer());
    await loginSuccess(systemBrowser, 'system-admin/login');
    await systemBrowser
      .post(`${API}/switch-context`)
      .send({ hospitalId: hospitals.first })
      .expect(403, {
        statusCode: 403,
        message: SWITCH_ERROR,
        error: 'Forbidden',
      });
  });

  it('locks a resolved account across all login interfaces, sends one notice, expires, and resets after success (FR-AUTH-09)', async () => {
    const browser = request.agent(app.getHttpServer());
    const endpoints = [
      'app/login',
      'hospital-admin/login',
      'system-admin/login',
      'app/login',
      'hospital-admin/login',
    ];
    for (const endpoint of endpoints) {
      await loginFailure(browser, endpoint);
    }

    expect(lockoutEmails).toHaveLength(1);
    expect(lockoutEmails[0].email).toBe(user.email);
    expect(lockoutEmails[0].lockedAt).toBeInstanceOf(Date);
    expect(lockoutEmails[0].unlocksAt).toBeInstanceOf(Date);
    expect(typeof lockoutEmails[0].ipAddress).toBe('string');
    const failedRows = await prisma.loginAttempt.findMany({
      where: { userId: user.id, succeeded: false },
      orderBy: { attemptedAt: 'desc' },
      take: 5,
      select: { id: true, interface: true },
    });
    expect(
      new Set(failedRows.map(({ interface: authInterface }) => authInterface)),
    ).toEqual(new Set(['app', 'hospital_admin_web', 'system_admin_web']));

    const countBeforeLockedAttempts = await prisma.loginAttempt.count({
      where: { userId: user.id },
    });
    for (const endpoint of [
      'app/login',
      'hospital-admin/login',
      'system-admin/login',
    ]) {
      const response = await browser
        .post(`${API}/${endpoint}`)
        .send({ identifier: user.email, password: PASSWORD })
        .expect(401);
      expect((response.body as ErrorResponse).message).toBe(GENERIC_ERROR);
    }
    expect(
      await prisma.loginAttempt.count({ where: { userId: user.id } }),
    ).toBe(countBeforeLockedAttempts);
    expect(lockoutEmails).toHaveLength(1);

    const lockAuditRows = await prisma.auditLog.findMany({
      where: {
        userId: user.id,
        action: AuditAction.LOGIN_FAILED,
        itemType: 'authentication',
      },
      select: { changes: true },
    });
    expect(
      lockAuditRows.filter(
        ({ changes }) =>
          typeof changes === 'object' &&
          changes !== null &&
          !Array.isArray(changes) &&
          changes.locked === true,
      ),
    ).toHaveLength(1);

    const failureIds = failedRows.map(({ id }) => id);
    await prisma.loginAttempt.updateMany({
      where: { id: { in: failureIds } },
      data: { attemptedAt: new Date(Date.now() - 16 * 60 * 1000) },
    });
    await loginSuccess(browser);

    for (let index = 0; index < 4; index += 1) {
      await loginFailure(browser, 'app/login');
    }
    await loginSuccess(browser);
    for (let index = 0; index < 4; index += 1) {
      await loginFailure(browser, 'app/login');
    }
    await loginSuccess(browser);
    expect(lockoutEmails).toHaveLength(1);
  });

  it('returns generic 401 and keeps the lock when the lockout email service throws (FR-AUTH-09)', async () => {
    const browser = request.agent(app.getHttpServer());
    await resetUserLockout(browser);
    const startedAt = new Date();
    const auditRowsBefore = await prisma.auditLog.findMany({
      where: {
        userId: user.id,
        action: AuditAction.LOGIN_FAILED,
        itemType: 'authentication',
      },
      select: { changes: true },
    });
    const lockedAuditsBefore = auditRowsBefore.filter(
      ({ changes }) =>
        typeof changes === 'object' &&
        changes !== null &&
        !Array.isArray(changes) &&
        changes.locked === true,
    ).length;

    rejectLockoutEmails = true;
    try {
      for (let index = 0; index < 5; index += 1) {
        await loginFailure(browser, 'app/login');
      }
      const lockedResponse = await browser
        .post(`${API}/app/login`)
        .send({ identifier: user.email, password: PASSWORD })
        .expect(401);
      expect((lockedResponse.body as ErrorResponse).message).toBe(
        GENERIC_ERROR,
      );
    } finally {
      rejectLockoutEmails = false;
    }

    expect(
      await prisma.loginAttempt.count({
        where: {
          userId: user.id,
          succeeded: false,
          attemptedAt: { gte: startedAt },
        },
      }),
    ).toBe(5);
    const auditRowsAfter = await prisma.auditLog.findMany({
      where: {
        userId: user.id,
        action: AuditAction.LOGIN_FAILED,
        itemType: 'authentication',
      },
      select: { changes: true },
    });
    expect(
      auditRowsAfter.filter(
        ({ changes }) =>
          typeof changes === 'object' &&
          changes !== null &&
          !Array.isArray(changes) &&
          changes.locked === true,
      ),
    ).toHaveLength(lockedAuditsBefore + 1);
  });

  it('keeps the login lock when its audit write fails (FR-AUTH-09, BR-09)', async () => {
    const browser = request.agent(app.getHttpServer());
    await resetUserLockout(browser);
    const startedAt = new Date();
    const audit = jest
      .spyOn(app.get(AuditService), 'record')
      .mockRejectedValue(new Error('test audit write failure'));

    try {
      for (let index = 0; index < 5; index += 1) {
        await loginFailure(browser, 'app/login');
      }
      expect(audit).toHaveBeenCalledTimes(6);
    } finally {
      audit.mockRestore();
    }

    expect(
      await prisma.loginAttempt.count({
        where: {
          userId: user.id,
          succeeded: false,
          attemptedAt: { gte: startedAt },
        },
      }),
    ).toBe(5);
    const countBeforeLockedRequest = await prisma.loginAttempt.count({
      where: { userId: user.id },
    });
    const lockedResponse = await browser
      .post(`${API}/app/login`)
      .send({ identifier: user.email, password: PASSWORD })
      .expect(401);
    expect((lockedResponse.body as ErrorResponse).message).toBe(GENERIC_ERROR);
    expect(
      await prisma.loginAttempt.count({ where: { userId: user.id } }),
    ).toBe(countBeforeLockedRequest);
  });

  it('returns generic 401 when a real SMTP send fails against an unreachable host (FR-AUTH-09)', async () => {
    const previousEnvironment = {
      mailTransport: process.env.MAIL_TRANSPORT,
      smtpHost: process.env.SMTP_HOST,
      smtpPort: process.env.SMTP_PORT,
    };
    process.env.MAIL_TRANSPORT = 'smtp';
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = '1';

    let realEmailApp: INestApplication<App> | undefined;
    try {
      const module = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(StorageService)
        .useValue(new InMemoryStorageFake())
        .compile();
      realEmailApp = module.createNestApplication();
      realEmailApp.setGlobalPrefix('api', { exclude: ['health'] });
      realEmailApp.enableVersioning({
        type: VersioningType.URI,
        defaultVersion: '1',
      });
      realEmailApp.useGlobalPipes(
        new ValidationPipe({ whitelist: true, transform: true }),
      );
      await realEmailApp.init();

      const browser = request.agent(realEmailApp.getHttpServer());
      await resetUserLockout(request.agent(app.getHttpServer()));
      for (let index = 0; index < 5; index += 1) {
        const response = await browser
          .post(`${API}/app/login`)
          .send({ identifier: user.email, password: 'WrongPassword1' })
          .expect(401);
        expect((response.body as ErrorResponse).message).toBe(GENERIC_ERROR);
      }

      const lockedResponse = await browser
        .post(`${API}/app/login`)
        .send({ identifier: user.email, password: PASSWORD })
        .expect(401);
      expect((lockedResponse.body as ErrorResponse).message).toBe(
        GENERIC_ERROR,
      );
      expect(
        await prisma.loginAttempt.count({
          where: {
            userId: user.id,
            succeeded: false,
            attemptedAt: { gte: new Date(Date.now() - 60 * 1000) },
          },
        }),
      ).toBe(5);
    } finally {
      await realEmailApp?.close();
      restoreEnvironmentVariable(
        'MAIL_TRANSPORT',
        previousEnvironment.mailTransport,
      );
      restoreEnvironmentVariable('SMTP_HOST', previousEnvironment.smtpHost);
      restoreEnvironmentVariable('SMTP_PORT', previousEnvironment.smtpPort);
    }
  });

  it('locks unknown identifiers without adding attempts during the lock or emailing anyone (FR-AUTH-09)', async () => {
    const identifier = `unknown-${randomUUID()}@naillog.test`;
    unknownIdentifiers.push(identifier);
    const identifierHash = hashIdentityDocument(identifier, IDENTITY_KEY);
    const browser = request.agent(app.getHttpServer());
    const emailCount = lockoutEmails.length;

    for (let index = 0; index < 5; index += 1) {
      await loginFailure(browser, 'app/login', identifier);
    }
    const attemptsDuringLock = await prisma.loginAttempt.count({
      where: { identifierHash },
    });
    const lockedResponse = await browser
      .post(`${API}/app/login`)
      .send({ identifier, password: PASSWORD })
      .expect(401);
    expect((lockedResponse.body as ErrorResponse).message).toBe(GENERIC_ERROR);
    expect(await prisma.loginAttempt.count({ where: { identifierHash } })).toBe(
      attemptsDuringLock,
    );
    expect(lockoutEmails).toHaveLength(emailCount);

    await prisma.loginAttempt.updateMany({
      where: { identifierHash },
      data: { attemptedAt: new Date(Date.now() - 16 * 60 * 1000) },
    });
    await loginFailure(browser, 'app/login', identifier);
    expect(await prisma.loginAttempt.count({ where: { identifierHash } })).toBe(
      attemptsDuringLock + 1,
    );
    expect(lockoutEmails).toHaveLength(emailCount);

    const browserForKnownAccount = request.agent(app.getHttpServer());
    await resetUserLockout(browserForKnownAccount);
    for (let index = 0; index < 5; index += 1) {
      await loginFailure(browserForKnownAccount, 'app/login');
    }
    const knownAccountResponse = await browserForKnownAccount
      .post(`${API}/app/login`)
      .send({ identifier: user.email, password: PASSWORD });
    expect(knownAccountResponse.status).toBe(lockedResponse.status);
    expect(knownAccountResponse.body).toEqual(lockedResponse.body);
  });
});

function cookie(response: SetCookieResponse, name: string): string {
  const found = (response.headers['set-cookie'] ?? []).find((value) =>
    value.startsWith(`${name}=`),
  );
  if (!found) throw new Error(`Missing ${name} cookie`);
  return found.split(';')[0];
}

function restoreEnvironmentVariable(
  name: string,
  value: string | undefined,
): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}
