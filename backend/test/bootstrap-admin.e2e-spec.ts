import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { StorageService } from '../src/media/storage.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { InMemoryStorageFake } from './storage.fake';

const PASSWORD = 'BootstrapStrong123';
const EMAIL = 'bootstrap-admin@naillog.test';

describe('bootstrap admin CLI (PostgreSQL e2e)', () => {
  let app: INestApplication<App> | undefined;
  let prisma: PrismaClient | undefined;
  let basePrisma: PrismaClient | undefined;
  let databaseName: string | undefined;
  let isolatedUrl: string | undefined;
  let originalDatabaseUrl: string | undefined;

  const runCommand = (overrides: Record<string, string>) =>
    spawnSync('node_modules/.bin/tsx', ['prisma/bootstrap-admin.ts'], {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: {
        ...process.env,
        ...overrides,
        DATABASE_URL: isolatedUrl,
        FRONTEND_URL: 'https://app.naillog.test',
      },
    });

  beforeAll(async () => {
    const testDatabaseUrl = process.env.TEST_DATABASE_URL;
    if (!testDatabaseUrl) {
      throw new Error('TEST_DATABASE_URL is required for bootstrap e2e tests');
    }
    originalDatabaseUrl = process.env.DATABASE_URL;
    const parsedUrl = new URL(testDatabaseUrl);
    databaseName = `naillog_bootstrap_test_${randomBytes(8).toString('hex')}`;
    parsedUrl.pathname = `/${databaseName}`;
    parsedUrl.searchParams.set('schema', 'public');
    isolatedUrl = parsedUrl.toString();
    basePrisma = new PrismaClient({
      datasources: { db: { url: testDatabaseUrl } },
    });
    await basePrisma.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: isolatedUrl },
      stdio: 'pipe',
    });

    process.env.DATABASE_URL = isolatedUrl;
    const module = await Test.createTestingModule({ imports: [AppModule] })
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
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    if (databaseName && basePrisma) {
      await basePrisma.$executeRawUnsafe(
        `DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`,
      );
    }
    await basePrisma?.$disconnect();
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  afterEach(async () => {
    if (!prisma) return;
    await prisma.userSession.deleteMany();
    await prisma.loginAttempt.deleteMany();
    await prisma.systemAdminGrant.deleteMany();
    await prisma.userEmailAddress.deleteMany();
    await prisma.user.deleteMany();
  });

  it('creates an admin, audits the bootstrap and permits system-admin login', async () => {
    const result = runCommand({
      BOOTSTRAP_ADMIN_EMAIL: EMAIL,
      BOOTSTRAP_ADMIN_FIRST_NAME: 'Bootstrap',
      BOOTSTRAP_ADMIN_LAST_NAME: 'Administrator',
      BOOTSTRAP_ADMIN_PASSWORD: PASSWORD,
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(EMAIL);
    expect(result.stdout).toContain('https://app.naillog.test/system-admin');
    expect(`${result.stdout}${result.stderr}`).not.toContain(PASSWORD);

    const user = await prisma!.user.findFirstOrThrow({
      where: { emails: { some: { email: EMAIL } } },
      include: { emails: true, systemAdminGrants: true },
    });
    expect(user.status).toBe('active');
    expect(user.termsVersion).toBe('0.4');
    expect(user.termsAcceptedAt).toBeInstanceOf(Date);
    expect(user.systemAdminGrants).toHaveLength(1);
    expect(user.emails).toHaveLength(1);
    const audit = await prisma!.auditLog.findFirstOrThrow({
      where: { userId: user.id, device: 'bootstrap-cli' },
    });
    expect(audit.action).toBe('CREATED');
    expect(audit.interface).toBe('system_admin_web');

    await request(app!.getHttpServer())
      .post('/api/v1/auth/system-admin/login')
      .send({ identifier: EMAIL, password: PASSWORD })
      .expect(200);
  });

  it('rejects invalid email and weak password without creating users or printing passwords', async () => {
    for (const [email, password, expectedMessage] of [
      ['not-an-email', PASSWORD, 'valid email address'],
      ['weak-password@naillog.test', 'weak', 'contain letters and numbers'],
    ]) {
      const result = runCommand({
        BOOTSTRAP_ADMIN_EMAIL: email,
        BOOTSTRAP_ADMIN_FIRST_NAME: 'Invalid',
        BOOTSTRAP_ADMIN_LAST_NAME: 'Account',
        BOOTSTRAP_ADMIN_PASSWORD: password,
      });
      expect(result.status).toBe(1);
      expect(`${result.stdout}${result.stderr}`).toContain(expectedMessage);
      expect(`${result.stdout}${result.stderr}`).not.toContain(password);
    }
    expect(await prisma!.user.count()).toBe(0);
  });

  it('refuses when an active system administrator already exists', async () => {
    const created = runCommand({
      BOOTSTRAP_ADMIN_EMAIL: EMAIL,
      BOOTSTRAP_ADMIN_FIRST_NAME: 'Bootstrap',
      BOOTSTRAP_ADMIN_LAST_NAME: 'Administrator',
      BOOTSTRAP_ADMIN_PASSWORD: PASSWORD,
    });
    expect(created.status).toBe(0);

    const retry = runCommand({
      BOOTSTRAP_ADMIN_EMAIL: 'second-admin@naillog.test',
      BOOTSTRAP_ADMIN_FIRST_NAME: 'Second',
      BOOTSTRAP_ADMIN_LAST_NAME: 'Administrator',
      BOOTSTRAP_ADMIN_PASSWORD: PASSWORD,
    });
    expect(retry.status).toBe(1);
    expect(retry.stderr).toContain(
      'active system administrator already exists',
    );
    expect(await prisma!.user.count()).toBe(1);
  });

  it('rolls back user creation when a later transaction write fails', async () => {
    const auditCountBefore = await prisma!.auditLog.count();
    await prisma!.user.create({
      data: {
        passwordHash: 'not-used-for-authentication',
        firstName: 'Existing',
        lastName: 'Account',
        emails: {
          create: { email: 'duplicate@naillog.test' },
        },
      },
    });

    const result = runCommand({
      BOOTSTRAP_ADMIN_EMAIL: 'duplicate@naillog.test',
      BOOTSTRAP_ADMIN_FIRST_NAME: 'Must',
      BOOTSTRAP_ADMIN_LAST_NAME: 'Rollback',
      BOOTSTRAP_ADMIN_PASSWORD: PASSWORD,
    });
    expect(result.status).toBe(1);
    expect(`${result.stdout}${result.stderr}`).not.toContain(PASSWORD);
    expect(
      await prisma!.user.findMany({ where: { firstName: 'Must' } }),
    ).toHaveLength(0);
    expect(await prisma!.user.count()).toBe(1);
    expect(await prisma!.systemAdminGrant.count()).toBe(0);
    expect(await prisma!.auditLog.count()).toBe(auditCountBefore);
  });

  it('refuses to run the development seed in production', () => {
    const result = spawnSync(
      process.execPath,
      ['-r', 'ts-node/register/transpile-only', 'prisma/seed.ts'],
      {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: { ...process.env, NODE_ENV: 'production' },
      },
    );
    expect(result.status).toBe(1);
    expect(`${result.stdout}${result.stderr}`).toContain(
      'Development seed is forbidden in production',
    );
  });
});
