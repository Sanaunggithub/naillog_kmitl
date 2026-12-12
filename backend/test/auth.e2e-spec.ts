import {
  INestApplication,
  VersioningType,
  ValidationPipe,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1/auth';
const PASSWORD = 'Password123';
const IDENTITY_KEY = process.env.NATIONAL_ID_HASH_KEY!;

type TestUser = { id: string; email: string };
type SetCookieResponse = {
  body: unknown;
  headers: { 'set-cookie'?: string[] };
};
type LoginChoiceResponse = {
  requiresHospitalChoice: boolean;
  loginTicket: string;
  hospitals: Array<{ id: string; name: string; roles: string[] }>;
};
type ErrorResponse = { message: string };
type SelectedHospitalResponse = {
  hospital: { id: string; name: string };
  role: string;
};

describe('Authentication (e2e; FR-AUTH-04 through FR-AUTH-12)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jwt: JwtService;
  let events: EventEmitter2;
  let systemAdmin: TestUser;
  let hospitalAdmin: TestUser;
  let doctor: TestUser;
  let staff: TestUser;
  let multi: TestUser;
  let hospitalA: { id: string };
  let hospitalB: { id: string };
  let baselineSessionIds = new Set<string>();
  let baselineLoginAttemptIds = new Set<bigint>();
  const temporaryRoleIds = new Set<string>();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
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
    events = app.get(EventEmitter2);

    const addresses = await prisma.userEmailAddress.findMany({
      where: {
        email: {
          in: [
            'sysadmin@naillog.test',
            'admin-a@naillog.test',
            'doctor-a@naillog.test',
            'staff-a@naillog.test',
            'multi-a@naillog.test',
          ],
        },
      },
      select: { email: true, userId: true },
    });
    const users = new Map(
      addresses.map(({ email, userId }) => [email, userId]),
    );
    const requireUser = (email: string): TestUser => {
      const id = users.get(email);
      if (!id)
        throw new Error(
          'Run the development seed against TEST_DATABASE_URL before e2e tests',
        );
      return { id, email };
    };
    systemAdmin = requireUser('sysadmin@naillog.test');
    hospitalAdmin = requireUser('admin-a@naillog.test');
    doctor = requireUser('doctor-a@naillog.test');
    staff = requireUser('staff-a@naillog.test');
    multi = requireUser('multi-a@naillog.test');
    const hospitals = await prisma.hospital.findMany({
      where: { nameEn: { in: ['Naillog Hospital A', 'Naillog Hospital B'] } },
      select: { id: true, nameEn: true },
    });
    hospitalA = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital A',
    )!;
    hospitalB = hospitals.find(
      ({ nameEn }) => nameEn === 'Naillog Hospital B',
    )!;
    if (!hospitalA || !hospitalB) {
      throw new Error(
        'Run the development seed against TEST_DATABASE_URL before e2e tests',
      );
    }

    const existingSessions = await prisma.userSession.findMany({
      where: {
        userId: {
          in: [systemAdmin.id, hospitalAdmin.id, doctor.id, staff.id, multi.id],
        },
      },
      select: { id: true },
    });
    baselineSessionIds = new Set(existingSessions.map(({ id }) => id));
    const existingAttempts = await prisma.loginAttempt.findMany({
      select: { id: true },
    });
    baselineLoginAttemptIds = new Set(existingAttempts.map(({ id }) => id));
  });

  afterAll(async () => {
    if (prisma && systemAdmin) {
      await prisma.membershipRole.deleteMany({
        where: { id: { in: [...temporaryRoleIds] } },
      });
      await prisma.userSession.deleteMany({
        where: {
          userId: {
            in: [
              systemAdmin.id,
              hospitalAdmin.id,
              doctor.id,
              staff.id,
              multi.id,
            ],
          },
          ...(baselineSessionIds.size
            ? { id: { notIn: [...baselineSessionIds] } }
            : {}),
        },
      });
      await prisma.loginAttempt.deleteMany({
        where: baselineLoginAttemptIds.size
          ? { id: { notIn: [...baselineLoginAttemptIds] } }
          : {},
      });
    }
    await app?.close();
  });

  it('accepts each interface only for eligible users and enforces system-admin email login', async () => {
    await request(app.getHttpServer())
      .post(`${API}/system-admin/login`)
      .send({ identifier: 'sysadmin@naillog.test', password: PASSWORD })
      .expect(200);
    await request(app.getHttpServer())
      .post(`${API}/hospital-admin/login`)
      .send({ identifier: 'admin-a@naillog.test', password: PASSWORD })
      .expect(200);
    await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: 'doctor-a@naillog.test', password: PASSWORD })
      .expect(200);

    await expectLoginFailure(
      `${API}/system-admin/login`,
      'doctor-a@naillog.test',
    );
    await expectLoginFailure(
      `${API}/hospital-admin/login`,
      'doctor-a@naillog.test',
    );
    await expectLoginFailure(`${API}/app/login`, 'admin-a@naillog.test');
    await expectLoginFailure(`${API}/system-admin/login`, 'SEED-SYSADMIN-ID');
  });

  it('accepts any account email, hashed identity documents, and doctor licenses (FR-AUTH-04)', async () => {
    const alternateEmailLogin = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: 'MULTI-B@naillog.test', password: PASSWORD })
      .expect(200);
    expect(
      body<LoginChoiceResponse>(alternateEmailLogin).requiresHospitalChoice,
    ).toBe(true);

    await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: 'SEED-DOCTOR-A-ID', password: PASSWORD })
      .expect(200);
    await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: 'SEED-LICENSE-A', password: PASSWORD })
      .expect(200);
    await request(app.getHttpServer())
      .post(`${API}/hospital-admin/login`)
      .send({ identifier: 'SEED-ADMIN-A-ID', password: PASSWORD })
      .expect(200);

    const previousLicense = (
      await prisma.user.findUniqueOrThrow({
        where: { id: staff.id },
        select: { medicalLicenseNumber: true },
      })
    ).medicalLicenseNumber;
    await prisma.user.update({
      where: { id: staff.id },
      data: { medicalLicenseNumber: 'TEMP-STAFF-LICENSE' },
    });
    try {
      const failure = await request(app.getHttpServer())
        .post(`${API}/app/login`)
        .send({ identifier: 'TEMP-STAFF-LICENSE', password: PASSWORD })
        .expect(401);
      expect(body<ErrorResponse>(failure).message).toBe(
        'The details you entered are incorrect',
      );
    } finally {
      await prisma.user.update({
        where: { id: staff.id },
        data: { medicalLicenseNumber: previousLicense },
      });
    }
  });

  it('returns the same response for unknown identifiers and wrong passwords, and records only a hash (FR-AUTH-08)', async () => {
    let eventPayload: unknown;
    const listener = (payload: unknown) => {
      eventPayload = payload;
    };
    events.on('auth.login.failed', listener);
    const unknown = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .set('User-Agent', 'auth-e2e-device')
      .send({ identifier: 'missing@naillog.test', password: PASSWORD })
      .expect(401);
    const wrongPassword = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .set('User-Agent', 'auth-e2e-device')
      .send({ identifier: 'doctor-a@naillog.test', password: 'WrongPassword1' })
      .expect(401);
    events.removeListener('auth.login.failed', listener);

    expect(body<ErrorResponse>(unknown).message).toBe(
      'The details you entered are incorrect',
    );
    expect(body<ErrorResponse>(wrongPassword).message).toBe(
      body<ErrorResponse>(unknown).message,
    );
    expect(
      await prisma.loginAttempt.findFirst({
        where: {
          identifierHash: hashIdentityDocument(
            'missing@naillog.test',
            IDENTITY_KEY,
          ),
        },
        orderBy: { attemptedAt: 'desc' },
      }),
    ).toMatchObject({ succeeded: false, interface: 'app' });
    expect(JSON.stringify(eventPayload)).toContain('auth-e2e-device');
    expect(JSON.stringify(eventPayload)).not.toContain('missing@naillog.test');
  });

  it('reveals disabled-account status only after verifying the password (FR-AUTH-12)', async () => {
    const wrongPassword = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: 'disabled@naillog.test', password: 'WrongPassword1' })
      .expect(401);
    const rightPassword = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: 'disabled@naillog.test', password: PASSWORD })
      .expect(401);
    expect(body<ErrorResponse>(wrongPassword).message).toBe(
      'The details you entered are incorrect',
    );
    expect(body<ErrorResponse>(rightPassword).message).toBe(
      'You cannot log in. Please contact your administrator.',
    );
  });

  it('requires an authenticated, interface-bound hospital choice (FR-AUTH-05)', async () => {
    const choice = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({
        identifier: 'multi-a@naillog.test',
        password: PASSWORD,
        keepLoggedIn: true,
      })
      .expect(200);
    const choiceBody = body<LoginChoiceResponse>(choice);
    expect(choiceBody.requiresHospitalChoice).toBe(true);
    expect(choiceBody.hospitals).toHaveLength(2);
    expect(choiceBody.loginTicket).toBeDefined();
    const bindingCookie = cookie(choice, 'naillog_login_choice');
    const ticket = await jwt.verifyAsync<{ nonce: string }>(
      choiceBody.loginTicket,
    );

    const otherUserTicket = await jwt.signAsync(
      {
        sub: doctor.id,
        purpose: 'hospital-choice',
        interface: 'app',
        keepLoggedIn: true,
        nonce: randomUUID(),
      },
      { expiresIn: 300 },
    );
    await request(app.getHttpServer())
      .post(`${API}/select-hospital`)
      .set('Cookie', bindingCookie)
      .send({ loginTicket: otherUserTicket, hospitalId: hospitalA.id })
      .expect(401);

    const otherInterfaceTicket = await jwt.signAsync(
      {
        sub: multi.id,
        purpose: 'hospital-choice',
        interface: 'hospital_admin_web',
        keepLoggedIn: true,
        nonce: ticket.nonce,
      },
      { expiresIn: 300 },
    );
    await request(app.getHttpServer())
      .post(`${API}/select-hospital`)
      .set('Cookie', bindingCookie)
      .send({ loginTicket: otherInterfaceTicket, hospitalId: hospitalB.id })
      .expect(401);

    const expiredTicket = await jwt.signAsync(
      {
        sub: multi.id,
        purpose: 'hospital-choice',
        interface: 'app',
        keepLoggedIn: true,
        nonce: ticket.nonce,
      },
      { expiresIn: -1 },
    );
    await request(app.getHttpServer())
      .post(`${API}/select-hospital`)
      .set('Cookie', bindingCookie)
      .send({ loginTicket: expiredTicket, hospitalId: hospitalA.id })
      .expect(401);

    await request(app.getHttpServer())
      .post(`${API}/select-hospital`)
      .set('Cookie', bindingCookie)
      .send({ loginTicket: choiceBody.loginTicket, hospitalId: randomUUID() })
      .expect(401);

    const selected = await request(app.getHttpServer())
      .post(`${API}/select-hospital`)
      .set('Cookie', bindingCookie)
      .send({ loginTicket: choiceBody.loginTicket, hospitalId: hospitalB.id })
      .expect(200);
    expect(body<SelectedHospitalResponse>(selected).hospital.id).toBe(
      hospitalB.id,
    );
    expect(body<SelectedHospitalResponse>(selected).role).toBe('doctor');
    expect(cookie(selected, 'naillog_access_token')).toBeDefined();
    expect(cookie(selected, 'naillog_refresh_token')).toBeDefined();
  });

  it('selects a hospital through browser-scoped cookies for the app interface (FR-AUTH-05)', async () => {
    const browser = request.agent(app.getHttpServer());
    const choice = await browser
      .post(`${API}/app/login`)
      .send({ identifier: multi.email, password: PASSWORD })
      .expect(200);
    const choiceBody = body<LoginChoiceResponse>(choice);
    expect(choiceBody.requiresHospitalChoice).toBe(true);

    await browser
      .post(`${API}/select-hospital`)
      .send({ loginTicket: choiceBody.loginTicket, hospitalId: hospitalA.id })
      .expect(200);
    const profile = await browser.get(`${API}/me`).expect(200);
    expect(body<Record<string, unknown>>(profile)).toMatchObject({
      interface: 'app',
      hospital: { id: hospitalA.id, name: 'Naillog Hospital A' },
      role: 'doctor',
    });
  });

  it('selects a hospital through browser-scoped cookies for a multi-hospital admin (FR-AUTH-05)', async () => {
    const membership = await prisma.hospitalMembership.findFirstOrThrow({
      where: { userId: multi.id, hospitalId: hospitalA.id },
    });
    const role = await prisma.membershipRole.create({
      data: {
        membershipId: membership.id,
        role: 'hospital_admin',
        grantedBy: systemAdmin.id,
      },
    });
    temporaryRoleIds.add(role.id);

    try {
      const browser = request.agent(app.getHttpServer());
      const choice = await browser
        .post(`${API}/hospital-admin/login`)
        .send({ identifier: multi.email, password: PASSWORD })
        .expect(200);
      const choiceBody = body<LoginChoiceResponse>(choice);
      expect(choiceBody.requiresHospitalChoice).toBe(true);
      expect(choiceBody.hospitals).toHaveLength(2);

      await browser
        .post(`${API}/select-hospital`)
        .send({ loginTicket: choiceBody.loginTicket, hospitalId: hospitalA.id })
        .expect(200);
      const profile = await browser.get(`${API}/me`).expect(200);
      expect(body<Record<string, unknown>>(profile)).toMatchObject({
        interface: 'hospital_admin_web',
        hospital: { id: hospitalA.id, name: 'Naillog Hospital A' },
        role: 'hospital_admin',
      });
    } finally {
      await prisma.membershipRole.delete({ where: { id: role.id } });
      temporaryRoleIds.delete(role.id);
    }
  });

  it('rejects hospital selection when the login-choice cookie is absent (FR-AUTH-05)', async () => {
    const login = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: multi.email, password: PASSWORD })
      .expect(200);
    const choiceBody = body<LoginChoiceResponse>(login);

    await request(app.getHttpServer())
      .post(`${API}/select-hospital`)
      .send({ loginTicket: choiceBody.loginTicket, hospitalId: hospitalA.id })
      .expect(401);
  });

  it('starts a doctor+staff member as doctor (FR-AUTH-06)', async () => {
    const membership = await prisma.hospitalMembership.findFirstOrThrow({
      where: { userId: doctor.id, hospitalId: hospitalA.id },
    });
    const addedRole = await prisma.membershipRole.create({
      data: {
        membershipId: membership.id,
        role: 'hospital_staff',
        grantedBy: systemAdmin.id,
      },
    });
    temporaryRoleIds.add(addedRole.id);
    try {
      const response = await request(app.getHttpServer())
        .post(`${API}/app/login`)
        .send({ identifier: doctor.email, password: PASSWORD })
        .expect(200);
      expect(body<{ role: string }>(response).role).toBe('doctor');
    } finally {
      await prisma.membershipRole.delete({ where: { id: addedRole.id } });
      temporaryRoleIds.delete(addedRole.id);
    }
  });

  it('gives keep-me-logged-in sessions 3 days and others 24 hours, with no idle logout (FR-SES-01)', async () => {
    const HOUR_MS = 60 * 60 * 1000;
    const loginAt = Date.now();
    const persistent = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({
        identifier: doctor.email,
        password: PASSWORD,
        keepLoggedIn: true,
      })
      .expect(200);
    const persistentCookies = cookieLines(persistent);
    expect(
      persistentCookies.find((value) =>
        value.startsWith('naillog_access_token='),
      ),
    ).toContain('Max-Age=900');
    const persistentRefresh = persistentCookies.find((value) =>
      value.startsWith('naillog_refresh_token='),
    );
    expect(persistentRefresh).toContain('Path=/api/v1/auth;');
    expect(maxAgeSeconds(persistentRefresh)).toBeGreaterThan(72 * 3600 - 60);
    expect(maxAgeSeconds(persistentRefresh)).toBeLessThanOrEqual(72 * 3600);
    const persistentSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: await sessionIdOf(persistent, jwt) },
    });
    expect(persistentSession.expiresAt.getTime() - loginAt).toBeGreaterThan(
      72 * HOUR_MS - 60_000,
    );
    expect(persistentSession.expiresAt.getTime() - loginAt).toBeLessThan(
      72 * HOUR_MS + 60_000,
    );

    const standard = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({
        identifier: staff.email,
        password: PASSWORD,
        keepLoggedIn: false,
      })
      .expect(200);
    const standardRefresh = cookieLines(standard).find((value) =>
      value.startsWith('naillog_refresh_token='),
    );
    // Persistent cookie: closing the browser does not end a 24-hour session.
    expect(standardRefresh).toContain('Path=/api/v1/auth;');
    expect(maxAgeSeconds(standardRefresh)).toBeGreaterThan(24 * 3600 - 60);
    expect(maxAgeSeconds(standardRefresh)).toBeLessThanOrEqual(24 * 3600);
    expect(cookieLines(standard).join(';')).toContain('HttpOnly');
    expect(cookieLines(standard).join(';')).toContain('SameSite=Lax');

    const accessCookie = cookie(standard, 'naillog_access_token');
    const sessionId = await sessionIdOf(standard, jwt);
    const standardSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: sessionId },
    });
    expect(standardSession.expiresAt.getTime() - loginAt).toBeGreaterThan(
      24 * HOUR_MS - 60_000,
    );
    expect(standardSession.expiresAt.getTime() - loginAt).toBeLessThan(
      24 * HOUR_MS + 60_000,
    );

    // Hours without activity no longer log the user out.
    await prisma.userSession.update({
      where: { id: sessionId },
      data: { lastActiveAt: new Date(Date.now() - 5 * HOUR_MS) },
    });
    await request(app.getHttpServer())
      .get(`${API}/me`)
      .set('Cookie', accessCookie)
      .expect(200);
    await request(app.getHttpServer())
      .post(`${API}/refresh`)
      .set('Cookie', cookie(standard, 'naillog_refresh_token'))
      .expect(200);

    // Once the fixed expiry passes, the session ends even for an active user.
    await prisma.userSession.update({
      where: { id: sessionId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await request(app.getHttpServer())
      .get(`${API}/me`)
      .set('Cookie', accessCookie)
      .expect(401);
    await expect(
      prisma.userSession.findUniqueOrThrow({ where: { id: sessionId } }),
    ).resolves.toMatchObject({ revokedReason: 'session_expired' });
  });

  it('refresh keeps the original expiry and its cookie runs out with the session', async () => {
    const login = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({
        identifier: doctor.email,
        password: PASSWORD,
        keepLoggedIn: false,
      })
      .expect(200);
    const sessionId = await sessionIdOf(login, jwt);
    const fixedExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await prisma.userSession.update({
      where: { id: sessionId },
      data: { expiresAt: fixedExpiry },
    });
    const refreshed = await request(app.getHttpServer())
      .post(`${API}/refresh`)
      .set('Cookie', cookie(login, 'naillog_refresh_token'))
      .expect(200);
    const refreshLine = cookieLines(refreshed).find((value) =>
      value.startsWith('naillog_refresh_token='),
    );
    expect(refreshLine).toContain('Path=/api/v1/auth;');
    expect(maxAgeSeconds(refreshLine)).toBeLessThanOrEqual(2 * 3600);
    expect(maxAgeSeconds(refreshLine)).toBeGreaterThan(2 * 3600 - 60);
    await expect(
      prisma.userSession.findUniqueOrThrow({ where: { id: sessionId } }),
    ).resolves.toMatchObject({ expiresAt: fixedExpiry });
  });

  it('rotates refresh tokens and revokes a session when a rotated token is reused', async () => {
    const login = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({
        identifier: doctor.email,
        password: PASSWORD,
        keepLoggedIn: true,
      })
      .expect(200);
    const oldRefresh = cookie(login, 'naillog_refresh_token');
    const sessionId = oldRefresh.split('=')[1].split('.')[0];
    const rotated = await request(app.getHttpServer())
      .post(`${API}/refresh`)
      .set('Cookie', oldRefresh)
      .expect(200);
    const newRefresh = cookie(rotated, 'naillog_refresh_token');
    expect(newRefresh).toBeDefined();
    expect(newRefresh).not.toBe(oldRefresh);

    await request(app.getHttpServer())
      .post(`${API}/refresh`)
      .set('Cookie', oldRefresh)
      .expect(401);
    await expect(
      prisma.userSession.findUniqueOrThrow({ where: { id: sessionId } }),
    ).resolves.toMatchObject({ revokedReason: 'refresh_token_reuse' });
  });

  it('revokes access immediately when a role is removed (FR-SES-03, FR-ACC-05)', async () => {
    const membership = await prisma.hospitalMembership.findFirstOrThrow({
      where: { userId: doctor.id, hospitalId: hospitalA.id },
    });
    const role = await prisma.membershipRole.findFirstOrThrow({
      where: { membershipId: membership.id, role: 'doctor', revokedAt: null },
    });
    const login = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: doctor.email, password: PASSWORD })
      .expect(200);
    const accessCookie = cookie(login, 'naillog_access_token');
    await prisma.membershipRole.update({
      where: { id: role.id },
      data: { revokedAt: new Date(), revokedBy: systemAdmin.id },
    });
    try {
      await request(app.getHttpServer())
        .get(`${API}/me`)
        .set('Cookie', accessCookie)
        .expect(401);
    } finally {
      await prisma.membershipRole.update({
        where: { id: role.id },
        data: { revokedAt: null, revokedBy: null },
      });
    }
  });

  it('revokes access immediately after a hospital is soft-deleted (FR-SES-03, FR-ACC-05)', async () => {
    const original = await prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalA.id },
      select: { status: true, deletedAt: true, deletedBy: true },
    });
    const login = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: doctor.email, password: PASSWORD })
      .expect(200);
    const accessCookie = cookie(login, 'naillog_access_token');
    await prisma.hospital.update({
      where: { id: hospitalA.id },
      data: {
        status: 'deleted',
        deletedAt: new Date(),
        deletedBy: systemAdmin.id,
      },
    });
    try {
      await request(app.getHttpServer())
        .get(`${API}/me`)
        .set('Cookie', accessCookie)
        .expect(401);
    } finally {
      await prisma.hospital.update({
        where: { id: hospitalA.id },
        data: original,
      });
    }
  });

  it('changes the password and revokes all sessions (FR-PI-07, FR-SES-01)', async () => {
    const original = await prisma.user.findUniqueOrThrow({
      where: { id: doctor.id },
      select: { passwordHash: true, passwordChangedAt: true },
    });
    const first = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: doctor.email, password: PASSWORD })
      .expect(200);
    const second = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: doctor.email, password: PASSWORD })
      .expect(200);
    const firstCookie = cookie(first, 'naillog_access_token');
    const secondCookie = cookie(second, 'naillog_access_token');
    try {
      await request(app.getHttpServer())
        .post(`${API}/change-password`)
        .set('Cookie', firstCookie)
        .send({ currentPassword: PASSWORD, newPassword: 'ChangedPassword123' })
        .expect(200);
      await request(app.getHttpServer())
        .get(`${API}/me`)
        .set('Cookie', firstCookie)
        .expect(401);
      await request(app.getHttpServer())
        .get(`${API}/me`)
        .set('Cookie', secondCookie)
        .expect(401);
      await request(app.getHttpServer())
        .post(`${API}/app/login`)
        .send({ identifier: doctor.email, password: 'ChangedPassword123' })
        .expect(200);
    } finally {
      await prisma.user.update({
        where: { id: doctor.id },
        data: original,
      });
    }
  });

  it('revokes the current session and clears cookies on logout (FR-SES-02)', async () => {
    const login = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: doctor.email, password: PASSWORD })
      .expect(200);
    const accessCookie = cookie(login, 'naillog_access_token');
    const claims = await jwt.verifyAsync<{ sid: string }>(
      accessCookie.split('=').slice(1).join('='),
    );
    const logout = await request(app.getHttpServer())
      .post(`${API}/logout`)
      .set('Cookie', accessCookie)
      .expect(200);
    expect(cookieLines(logout).join(';')).toContain('naillog_access_token=;');
    await expect(
      prisma.userSession.findUniqueOrThrow({ where: { id: claims.sid } }),
    ).resolves.toMatchObject({ revokedReason: 'logout' });
  });

  it('defaults to deny and returns only safe identity data from /me', async () => {
    await request(app.getHttpServer()).get(`${API}/me`).expect(401);
    const login = await request(app.getHttpServer())
      .post(`${API}/app/login`)
      .send({ identifier: doctor.email, password: PASSWORD })
      .expect(200);
    const profile = await request(app.getHttpServer())
      .get(`${API}/me`)
      .set('Cookie', cookie(login, 'naillog_access_token'))
      .expect(200);
    const profileBody = body<Record<string, unknown>>(profile);
    const serialized = JSON.stringify(profileBody);
    expect(serialized).not.toMatch(
      /passwordHash|identityDocument|medicalLicense|token/i,
    );
    expect(serialized).not.toContain('SEED-DOCTOR-A-ID');
    expect(profileBody).toMatchObject({
      interface: 'app',
      hospital: { id: hospitalA.id },
      role: 'doctor',
    });
    expect(profileBody.user).not.toHaveProperty('email');
  });

  it('returns the active system-admin email in the authenticated profile', async () => {
    const login = await request(app.getHttpServer())
      .post(`${API}/system-admin/login`)
      .send({ identifier: systemAdmin.email, password: PASSWORD })
      .expect(200);
    const profile = await request(app.getHttpServer())
      .get(`${API}/me`)
      .set('Cookie', cookie(login, 'naillog_access_token'))
      .expect(200);

    expect(body<Record<string, unknown>>(profile)).toMatchObject({
      interface: 'system_admin_web',
      role: 'system_admin',
      user: {
        firstName: 'System',
        lastName: 'Administrator',
        email: systemAdmin.email,
      },
    });
  });

  async function expectLoginFailure(path: string, identifier: string) {
    const response = await request(app.getHttpServer())
      .post(path)
      .send({ identifier, password: PASSWORD })
      .expect(401);
    expect(body<ErrorResponse>(response).message).toBe(
      'The details you entered are incorrect',
    );
  }
});

function cookie(response: SetCookieResponse, name: string): string {
  const found = cookieLines(response).find((value) =>
    value.startsWith(`${name}=`),
  );
  if (!found) throw new Error(`Missing ${name} cookie`);
  return found.split(';')[0];
}

function maxAgeSeconds(line: string | undefined): number {
  const match = /Max-Age=(\d+)/.exec(line ?? '');
  if (!match) throw new Error(`Missing Max-Age in ${line}`);
  return Number(match[1]);
}

async function sessionIdOf(
  response: SetCookieResponse,
  jwt: JwtService,
): Promise<string> {
  const accessCookie = cookie(response, 'naillog_access_token');
  const claims = await jwt.verifyAsync<{ sid: string }>(
    accessCookie.split('=').slice(1).join('='),
  );
  return claims.sid;
}

function cookieLines(response: SetCookieResponse): string[] {
  return response.headers['set-cookie'] ?? [];
}

function body<T>(response: SetCookieResponse): T {
  return response.body as T;
}
