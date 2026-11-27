import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuditAction } from '../src/audit/audit.constants';
import { AuditService } from '../src/audit/audit.service';
import { decryptIdentityDocument } from '../src/common/identity-encryption';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1/invitations';
const VALID_PASSWORD = 'NailLogPass123';
const TEST_KEY = process.env.NATIONAL_ID_HASH_KEY!;

function responseBody(response: { body: unknown }): {
  code?: string;
  expiresAt?: string;
  message?: string;
  sender?: string;
  statusCode?: number;
  suggestedFlow?: string;
} {
  return response.body as {
    code?: string;
    expiresAt?: string;
    message?: string;
    sender?: string;
    statusCode?: number;
    suggestedFlow?: string;
  };
}

describe('Public invitation preview and acceptance (FR-INV-06/08/10; BR-05/09/15)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let senderId: string;
  let hospitalId: string;
  const invitationIds: string[] = [];
  const createdUserIds: string[] = [];

  async function createInvitation(
    email: string,
    roles: string[],
    options: {
      hospitalId?: string | null;
      status?: string;
      expiresAt?: Date;
      createdAt?: Date;
    } = {},
  ): Promise<{ id: string; token: string }> {
    const token = randomBytes(32).toString('base64url');
    const row = await prisma.invitation.create({
      data: {
        email,
        hospitalId:
          options.hospitalId === undefined ? hospitalId : options.hospitalId,
        senderUserId: senderId,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        status: options.status ?? 'pending',
        createdAt:
          options.createdAt ??
          (options.expiresAt
            ? new Date(options.expiresAt.getTime() - 1000)
            : undefined),
        expiresAt:
          options.expiresAt ?? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        roles: { create: roles.map((role) => ({ role })) },
      },
      select: { id: true },
    });
    invitationIds.push(row.id);
    return { id: row.id, token };
  }

  async function createActiveUser(
    email: string,
    extra: {
      identityDocumentType?: 'thai_national_id' | 'passport';
      identityDocumentNumber?: string;
      medicalLicenseNumber?: string;
    } = {},
  ): Promise<string> {
    const document = extra.identityDocumentNumber?.trim().toUpperCase();
    const user = await prisma.user.create({
      data: {
        firstName: 'Existing',
        lastName: `User${createdUserIds.length}`,
        passwordHash: await bcrypt.hash(VALID_PASSWORD, 4),
        identityDocumentType: extra.identityDocumentType,
        identityDocumentNumberHash: document
          ? hashIdentityDocument(document, TEST_KEY)
          : undefined,
        medicalLicenseNumber: extra.medicalLicenseNumber,
      },
      select: { id: true },
    });
    createdUserIds.push(user.id);
    await prisma.userEmailAddress.create({
      data: { userId: user.id, email },
    });
    return user.id;
  }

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

    const sender = await prisma.userEmailAddress.findFirst({
      where: { email: 'sysadmin@naillog.test' },
      select: { userId: true },
    });
    const hospital = await prisma.hospital.findFirst({
      where: { nameEn: 'Naillog Hospital A' },
      select: { id: true },
    });
    if (!sender || !hospital) {
      throw new Error(
        'Seed the dedicated TEST_DATABASE_URL before running invitation acceptance tests',
      );
    }
    senderId = sender.userId;
    hospitalId = hospital.id;
  });

  afterAll(async () => {
    if (prisma && invitationIds.length) {
      await prisma.invitation.deleteMany({
        where: { id: { in: invitationIds } },
      });
    }
    if (prisma && createdUserIds.length) {
      await prisma.userSession.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.loginAttempt.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.membershipRole.deleteMany({
        where: { membership: { userId: { in: createdUserIds } } },
      });
      await prisma.hospitalMembership.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.systemAdminGrant.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.userEmailAddress.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await app?.close();
  });

  it('previews valid invitations and reports new versus existing active accounts', async () => {
    const newInvitation = await createInvitation(
      `new-${randomUUID()}@naillog.test`,
      ['doctor'],
    );
    const existingEmail = `existing-${randomUUID()}@naillog.test`;
    await createActiveUser(existingEmail);
    const existingInvitation = await createInvitation(existingEmail, [
      'hospital_staff',
    ]);

    const newPreview = await request(app.getHttpServer())
      .get(`${API}/preview`)
      .query({ token: newInvitation.token })
      .expect(200);
    expect(responseBody(newPreview)).toMatchObject({
      hospital: 'Naillog Hospital A',
      roles: ['doctor'],
      suggestedFlow: 'new',
    });
    expect(typeof responseBody(newPreview).sender).toBe('string');
    expect(responseBody(newPreview).expiresAt).toBeTruthy();

    const existingPreview = await request(app.getHttpServer())
      .get(`${API}/preview`)
      .query({ token: existingInvitation.token })
      .expect(200);
    expect(responseBody(existingPreview).suggestedFlow).toBe('existing');
  });

  it('reports unknown, expired, revoked, and used links with the specified codes', async () => {
    const unknown = await request(app.getHttpServer())
      .get(`${API}/preview`)
      .query({ token: randomBytes(32).toString('base64url') })
      .expect(404);
    expect(responseBody(unknown).statusCode).toBe(404);

    const expired = await createInvitation(
      `expired-${randomUUID()}@naillog.test`,
      ['doctor'],
      { expiresAt: new Date(Date.now() - 1000) },
    );
    const revoked = await createInvitation(
      `revoked-${randomUUID()}@naillog.test`,
      ['doctor'],
      { status: 'revoked' },
    );
    const used = await createInvitation(
      `used-${randomUUID()}@naillog.test`,
      ['doctor'],
      { status: 'accepted' },
    );

    for (const [invite, code] of [
      [expired, 'INVITATION_EXPIRED'],
      [revoked, 'INVITATION_REVOKED'],
      [used, 'INVITATION_USED'],
    ] as const) {
      const response = await request(app.getHttpServer())
        .get(`${API}/preview`)
        .query({ token: invite.token })
        .expect(410);
      expect(responseBody(response).code).toBe(code);
    }
  });

  it('accepts a new staff account atomically, encrypts identity data, audits, and enables the correct login', async () => {
    const email = `new-staff-${randomUUID()}@naillog.test`;
    const invitation = await createInvitation(email, ['hospital_staff']);
    const response = await request(app.getHttpServer())
      .post(`${API}/accept-new`)
      .send({
        token: invitation.token,
        personalInfo: {
          firstName: 'New',
          lastName: 'Staff',
          phoneNumber: '0812345678',
          identityDocumentType: 'passport',
          identityDocumentNumber: 'AB123456',
        },
        password: VALID_PASSWORD,
        acceptTerms: true,
        termsVersion: '1.0',
      })
      .expect(201);
    expect(response.body).toEqual({ accepted: true, loginInterface: 'app' });

    const emailAddress = await prisma.userEmailAddress.findFirstOrThrow({
      where: { email },
      include: {
        user: {
          include: {
            hospitalMemberships: {
              where: { hospitalId },
              include: { roles: { where: { revokedAt: null } } },
            },
          },
        },
      },
    });
    createdUserIds.push(emailAddress.userId);
    expect(emailAddress.user.termsVersion).toBe('1.0');
    expect(emailAddress.user.termsAcceptedAt).toBeInstanceOf(Date);
    expect(emailAddress.user.phoneNumber).toBe('+66812345678');
    expect(
      decryptIdentityDocument(
        emailAddress.user.identityDocumentNumberEncrypted!,
        TEST_KEY,
      ),
    ).toBe('AB123456');
    expect(emailAddress.user.identityDocumentNumberHash).toBe(
      hashIdentityDocument('AB123456', TEST_KEY),
    );
    expect(emailAddress.user.hospitalMemberships).toHaveLength(1);
    expect(
      emailAddress.user.hospitalMemberships[0].roles.map(({ role }) => role),
    ).toEqual(['hospital_staff']);
    expect(
      await prisma.auditLog.count({
        where: {
          itemId: invitation.id,
          action: AuditAction.INVITATION_ACCEPTED,
        },
      }),
    ).toBe(1);

    await request(app.getHttpServer())
      .post('/api/v1/auth/app/login')
      .send({ identifier: email, password: VALID_PASSWORD })
      .expect(200);
  });

  it('creates a system-admin grant and returns the system-admin login interface', async () => {
    const email = `new-sysadmin-${randomUUID()}@naillog.test`;
    const invitation = await createInvitation(email, ['system_admin'], {
      hospitalId: null,
    });
    const response = await request(app.getHttpServer())
      .post(`${API}/accept-new`)
      .send({
        token: invitation.token,
        personalInfo: {
          firstName: 'New',
          lastName: 'SystemAdmin',
          phoneNumber: '812345678',
        },
        password: VALID_PASSWORD,
        acceptTerms: true,
        termsVersion: '1.0',
      })
      .expect(201);
    expect(response.body).toEqual({
      accepted: true,
      loginInterface: 'system_admin_web',
    });
    const address = await prisma.userEmailAddress.findFirstOrThrow({
      where: { email },
    });
    createdUserIds.push(address.userId);
    expect(
      await prisma.systemAdminGrant.count({
        where: { userId: address.userId, revokedAt: null },
      }),
    ).toBe(1);
    await request(app.getHttpServer())
      .post('/api/v1/auth/system-admin/login')
      .send({ identifier: email, password: VALID_PASSWORD })
      .expect(200);
  });

  it('re-checks the new versus existing flow and rolls back all writes on audit failure', async () => {
    const existingEmail = `active-${randomUUID()}@naillog.test`;
    await createActiveUser(existingEmail);
    const existingInvitation = await createInvitation(existingEmail, [
      'doctor',
    ]);
    const wrongNewFlow = await request(app.getHttpServer())
      .post(`${API}/accept-new`)
      .send({
        token: existingInvitation.token,
        personalInfo: { firstName: 'A', lastName: 'B' },
        password: VALID_PASSWORD,
        acceptTerms: true,
        termsVersion: '1.0',
      })
      .expect(409);
    expect(responseBody(wrongNewFlow).code).toBe('WRONG_FLOW');

    const newEmail = `rollback-${randomUUID()}@naillog.test`;
    const newInvitation = await createInvitation(newEmail, ['doctor']);
    const audit = app.get(AuditService);
    const auditSpy = jest
      .spyOn(audit, 'record')
      .mockRejectedValueOnce(new Error('simulated audit failure'));
    await request(app.getHttpServer())
      .post(`${API}/accept-new`)
      .send({
        token: newInvitation.token,
        personalInfo: { firstName: 'Rollback', lastName: 'Test' },
        password: VALID_PASSWORD,
        acceptTerms: true,
        termsVersion: '1.0',
      })
      .expect(500);
    auditSpy.mockRestore();
    expect(
      await prisma.userEmailAddress.findFirst({
        where: { email: newEmail },
      }),
    ).toBeNull();
    expect(
      await prisma.invitation.findUniqueOrThrow({
        where: { id: newInvitation.id },
      }),
    ).toMatchObject({ status: 'pending', acceptedBy: null });
  });

  it('rejects duplicate email, identity document, and medical license without identifying the holder', async () => {
    const duplicateEmail = `duplicate-${randomUUID()}@naillog.test`;
    await createActiveUser(duplicateEmail, {
      identityDocumentType: 'passport',
      identityDocumentNumber: 'ZX987654',
      medicalLicenseNumber: 'LICENSE123',
    });
    const cases = [
      {
        roles: ['doctor'],
        personalInfo: { firstName: 'Email', lastName: 'Duplicate' },
        email: duplicateEmail,
      },
      {
        roles: ['hospital_staff'],
        personalInfo: {
          firstName: 'ID',
          lastName: 'Duplicate',
          identityDocumentType: 'passport',
          identityDocumentNumber: 'ZX987654',
        },
      },
      {
        roles: ['doctor'],
        personalInfo: {
          firstName: 'License',
          lastName: 'Duplicate',
          medicalLicenseNumber: 'license123',
        },
      },
    ];
    for (const [index, scenario] of cases.entries()) {
      const invitedEmail = `duplicate-check-${index}-${randomUUID()}@naillog.test`;
      const invitation = await createInvitation(invitedEmail, scenario.roles);
      const response = await request(app.getHttpServer())
        .post(`${API}/accept-new`)
        .send({
          token: invitation.token,
          personalInfo: scenario.personalInfo,
          email: scenario.email,
          password: VALID_PASSWORD,
          acceptTerms: true,
          termsVersion: '1.0',
        })
        .expect(409);
      expect(responseBody(response).code).toBe('DUPLICATE_IDENTIFIER');
      expect(responseBody(response).message).not.toContain(duplicateEmail);
      expect(responseBody(response).message).not.toContain('ZX987654');
      expect(responseBody(response).message).not.toContain('LICENSE123');
      expect(
        await prisma.userEmailAddress.findFirst({
          where: { email: invitedEmail },
        }),
      ).toBeNull();
      expect(
        await prisma.invitation.findUniqueOrThrow({
          where: { id: invitation.id },
        }),
      ).toMatchObject({ status: 'pending', acceptedBy: null });
    }
  });

  it('requires credentials and ownership of the invited email for existing accounts, then prevents reuse', async () => {
    const accountEmail = `account-${randomUUID()}@naillog.test`;
    const invitedEmail = `invited-${randomUUID()}@naillog.test`;
    const userId = await createActiveUser(accountEmail);
    await prisma.userEmailAddress.create({
      data: { userId, email: invitedEmail },
    });
    const otherAccountEmail = `other-${randomUUID()}@naillog.test`;
    await createActiveUser(otherAccountEmail);
    const invitation = await createInvitation(invitedEmail, ['hospital_staff']);
    const body = {
      token: invitation.token,
      identifier: accountEmail,
      emailForHospital: invitedEmail,
      password: VALID_PASSWORD,
    };

    await request(app.getHttpServer())
      .post(`${API}/accept-existing`)
      .send({ ...body, password: 'wrong-password1' })
      .expect(401)
      .expect((response) =>
        expect(responseBody(response).message).toBe(
          'The details you entered are incorrect',
        ),
      );
    await request(app.getHttpServer())
      .post(`${API}/accept-existing`)
      .send({ ...body, identifier: otherAccountEmail })
      .expect(401)
      .expect((response) =>
        expect(responseBody(response).message).toBe(
          'The details you entered are incorrect',
        ),
      );
    const accepted = await request(app.getHttpServer())
      .post(`${API}/accept-existing`)
      .send(body)
      .expect(201);
    expect(responseBody(accepted)).toMatchObject({
      accepted: true,
      loginInterface: 'app',
    });
    expect(
      await prisma.hospitalMembership.findUnique({
        where: { userId_hospitalId: { userId, hospitalId } },
        include: { roles: { where: { revokedAt: null } } },
      }),
    ).toMatchObject({
      emailAddressId: (
        await prisma.userEmailAddress.findFirstOrThrow({
          where: { userId, email: invitedEmail },
          select: { id: true },
        })
      ).id,
      roles: [{ role: 'hospital_staff' }],
    });
    await request(app.getHttpServer())
      .post(`${API}/accept-existing`)
      .send(body)
      .expect(410)
      .expect((response) =>
        expect(responseBody(response).code).toBe('INVITATION_USED'),
      );
    expect(
      await prisma.auditLog.count({
        where: {
          itemId: invitation.id,
          action: AuditAction.INVITATION_ACCEPTED,
        },
      }),
    ).toBe(1);
  });
});
