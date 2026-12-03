import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import {
  EmailService,
  type EmailChangeConfirmationEmail,
} from '../src/email/email.service';
import { encryptIdentityDocument } from '../src/common/identity-encryption';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';

const API = '/api/v1';
const PASSWORD = 'Password123';
const IDENTITY_KEY = process.env.NATIONAL_ID_HASH_KEY!;

type CreatedUser = {
  id: string;
  email: string;
  hospitalEmails: Record<string, string>;
};

type LoginChoice = {
  loginTicket: string;
};

describe('My account, email changes, and preferences (e2e; FR-SET-03/06/07/09, FR-PI-08)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let hospitalA: { id: string };
  let hospitalB: { id: string };
  let doctor: CreatedUser;
  let staff: CreatedUser;
  const createdUserIds: string[] = [];
  const personalPatientIds: string[] = [];
  let personalPatientA: string;
  let personalPatientB: string;
  const sendEmailChangeConfirmation = jest
    .fn<Promise<void>, [EmailChangeConfirmationEmail]>()
    .mockResolvedValue(undefined);

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .overrideProvider(EmailService)
      .useValue({ sendEmailChangeConfirmation })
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

    const hospitals = await prisma.hospital.findMany({
      where: {
        nameEn: { in: ['Naillog Hospital A', 'Naillog Hospital B'] },
      },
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

    doctor = await createUser(
      'doctor',
      [
        {
          hospitalId: hospitalA.id,
          role: 'doctor',
          email: uniqueEmail('doctor-a'),
        },
        {
          hospitalId: hospitalB.id,
          role: 'hospital_staff',
          email: uniqueEmail('doctor-b'),
        },
      ],
      {
        identityType: 'passport',
        identityNumber: 'AB123456',
        license: 'DOC987654',
      },
    );
    staff = await createUser(
      'staff',
      [
        {
          hospitalId: hospitalA.id,
          role: 'hospital_staff',
          email: uniqueEmail('staff-a'),
        },
      ],
      {
        identityType: 'passport',
        identityNumber: 'AB987654',
      },
    );
    await createUser(
      'otherdoctor',
      [
        {
          hospitalId: hospitalB.id,
          role: 'doctor',
          email: uniqueEmail('otherdoctor-b'),
        },
      ],
      { license: 'DOC777777' },
    );
    personalPatientA = (
      await prisma.patient.create({
        data: {
          hospitalId: hospitalA.id,
          patientHn: `TAG-${randomUUID().slice(0, 8)}`,
          firstName: 'Personal',
          lastName: 'TagPatient',
          createdBy: doctor.id,
          createdByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;
    personalPatientB = (
      await prisma.patient.create({
        data: {
          hospitalId: hospitalB.id,
          patientHn: `TAG-${randomUUID().slice(0, 8)}`,
          firstName: 'Cross',
          lastName: 'Hospital',
          createdBy: doctor.id,
          createdByRole: 'doctor',
        },
        select: { id: true },
      })
    ).id;
    personalPatientIds.push(personalPatientA, personalPatientB);
  });

  afterAll(async () => {
    if (prisma && createdUserIds.length) {
      await prisma.userTagAssignment.deleteMany({
        where: { patientId: { in: personalPatientIds } },
      });
      await prisma.userHiddenPatient.deleteMany({
        where: { patientId: { in: personalPatientIds } },
      });
      await prisma.userTag.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.patient.deleteMany({
        where: { id: { in: personalPatientIds } },
      });
      await prisma.userSession.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.loginAttempt.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.emailChangeRequest.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.userHospitalPreference.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      const memberships = await prisma.hospitalMembership.findMany({
        where: { userId: { in: createdUserIds } },
        select: { id: true },
      });
      await prisma.membershipRole.deleteMany({
        where: { membershipId: { in: memberships.map(({ id }) => id) } },
      });
      await prisma.hospitalMembership.deleteMany({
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
    sendEmailChangeConfirmation.mockClear();
  });

  it('returns masked identifiers and each hospital email and role', async () => {
    const agent = await loginAs(doctor.email, hospitalA.id);
    const response = await agent.get(`${API}/me/account`).expect(200);
    const result = response.body as {
      identityDocumentNumber: string;
      medicalLicenseNumber: string;
      hospitals: Array<{
        hospitalId: string;
        email: string;
        roles: string[];
      }>;
      currentHospital: { id: string; nameEn: string } | null;
      currentRole: string;
    };

    expect(result.identityDocumentNumber).toBe('****3456');
    expect(result.medicalLicenseNumber).toBe('*****7654');
    expect(JSON.stringify(response.body)).not.toContain('AB123456');
    expect(JSON.stringify(response.body)).not.toContain('DOC987654');
    expect(result.hospitals).toEqual(
      expect.arrayContaining([
        {
          hospitalId: hospitalA.id,
          hospitalName: 'Naillog Hospital A',
          email: doctor.hospitalEmails[hospitalA.id],
          roles: ['doctor'],
        },
        {
          hospitalId: hospitalB.id,
          hospitalName: 'Naillog Hospital B',
          email: doctor.hospitalEmails[hospitalB.id],
          roles: ['hospital_staff'],
        },
      ]),
    );
    expect(result.currentHospital).toMatchObject({
      hospitalId: hospitalA.id,
      hospitalName: 'Naillog Hospital A',
    });
    expect(result.currentRole).toBe('doctor');
  });

  it('rejects role, status, and email fields in a self-update', async () => {
    const agent = await loginAs(doctor.email, hospitalA.id);
    for (const body of [
      { roles: ['hospital_admin'] },
      { status: 'disabled' },
      { email: 'forbidden@example.test' },
    ]) {
      await agent.patch(`${API}/me/account`).send(body).expect(400);
    }
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: doctor.id },
    });
    expect(user.status).toBe('active');
  });

  it('allows doctor profile fields, redacts identity audit diffs, and checks active uniqueness', async () => {
    const agent = await loginAs(doctor.email, hospitalA.id);
    const duplicateLicense = await agent
      .patch(`${API}/me/account`)
      .send({ medicalLicenseNumber: 'DOC777777' })
      .expect(409);
    expect((duplicateLicense.body as { message: string }).message).toBe(
      'One or more identifiers are already in use',
    );

    const duplicateIdentity = await agent
      .patch(`${API}/me/account`)
      .send({
        identityDocumentType: 'passport',
        identityDocumentNumber: 'AB987654',
      })
      .expect(409);
    expect((duplicateIdentity.body as { message: string }).message).toBe(
      'One or more identifiers are already in use',
    );

    const updated = await agent
      .patch(`${API}/me/account`)
      .send({
        firstName: 'Updated',
        title: 'Dr.',
        phoneNumber: '0812345678',
        identityDocumentType: 'passport',
        identityDocumentNumber: 'XY654321',
        medicalLicenseNumber: 'DOC123456',
      })
      .expect(200);
    const updatedAccount = updated.body as {
      currentHospital: { hospitalId: string; hospitalName: string } | null;
    };
    expect(updatedAccount.currentHospital).toMatchObject({
      hospitalId: hospitalA.id,
      hospitalName: 'Naillog Hospital A',
    });

    const updatedUser = await prisma.user.findUniqueOrThrow({
      where: { id: doctor.id },
    });
    expect(updatedUser.firstName).toBe('Updated');
    expect(updatedUser.phoneNumber).toBe('+66812345678');
    expect(updatedUser.medicalLicenseNumber).toBe('DOC123456');
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        userId: doctor.id,
        itemType: 'user',
        action: 'UPDATED',
      },
      orderBy: { occurredAt: 'desc' },
    });
    const changes = audit.changes as Record<
      string,
      { old: unknown; new: unknown }
    >;
    expect(changes.identityDocumentNumberHash).toEqual({
      old: '[redacted]',
      new: '[redacted]',
    });
    expect(JSON.stringify(audit.changes)).not.toContain('XY654321');
  });

  it('rejects doctor-only title and license fields for staff', async () => {
    const agent = await loginAs(staff.email, hospitalA.id);
    await agent.patch(`${API}/me/account`).send({ title: 'Dr.' }).expect(400);
    await agent
      .patch(`${API}/me/account`)
      .send({ medicalLicenseNumber: 'DOC123456' })
      .expect(400);
  });

  it('requires a new-email confirmation and only changes the selected hospital', async () => {
    const agent = await loginAs(doctor.email, hospitalA.id);
    await agent
      .post(`${API}/me/hospitals/${hospitalA.id}/email-change`)
      .send({ newEmail: staff.hospitalEmails[hospitalA.id] })
      .expect(409);

    const first = await agent
      .post(`${API}/me/hospitals/${hospitalA.id}/email-change`)
      .send({ newEmail: 'first-new-address@example.test' })
      .expect(201);
    const firstBody = first.body as { id: string; status: string };
    const firstToken = tokenFromEmail(0);
    const firstRow = await prisma.emailChangeRequest.findUniqueOrThrow({
      where: { id: firstBody.id },
    });
    expect(firstRow.tokenHash).toBe(hashToken(firstToken));
    expect(JSON.stringify(firstRow)).not.toContain(firstToken);
    expect(
      firstRow.expiresAt.getTime() - firstRow.createdAt.getTime(),
    ).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(
      firstRow.expiresAt.getTime() - firstRow.createdAt.getTime(),
    ).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
    const sentEmail = sendEmailChangeConfirmation.mock.calls[0]?.[0];
    if (!sentEmail) throw new Error('Expected email confirmation to be sent');
    expect(sentEmail.email).toBe('first-new-address@example.test');
    expect(sentEmail.confirmationLink).toBe(
      `http://localhost:3000/confirm-email?token=${firstToken}`,
    );
    const beforeConfirm = await prisma.hospitalMembership.findFirstOrThrow({
      where: { userId: doctor.id, hospitalId: hospitalA.id },
      include: { email: true },
    });
    expect(beforeConfirm.email.email).toBe(doctor.hospitalEmails[hospitalA.id]);

    const second = await agent
      .post(`${API}/me/hospitals/${hospitalA.id}/email-change`)
      .send({ newEmail: 'second-new-address@example.test' })
      .expect(201);
    const secondToken = tokenFromEmail(1);
    await request(app.getHttpServer())
      .post(`${API}/me/email-change/confirm`)
      .send({ token: firstToken })
      .expect(410);
    await request(app.getHttpServer())
      .post(`${API}/me/email-change/confirm`)
      .send({ token: secondToken })
      .expect(201)
      .expect({ status: 'confirmed' });
    await request(app.getHttpServer())
      .post(`${API}/me/email-change/confirm`)
      .send({ token: secondToken })
      .expect(410);

    const membershipA = await prisma.hospitalMembership.findFirstOrThrow({
      where: { userId: doctor.id, hospitalId: hospitalA.id },
      include: { email: true },
    });
    const membershipB = await prisma.hospitalMembership.findFirstOrThrow({
      where: { userId: doctor.id, hospitalId: hospitalB.id },
      include: { email: true },
    });
    expect(membershipA.email.email).toBe('second-new-address@example.test');
    expect(membershipB.email.email).toBe(doctor.hospitalEmails[hospitalB.id]);
    expect(
      await prisma.auditLog.findFirst({
        where: {
          userId: doctor.id,
          hospitalId: hospitalA.id,
          itemType: 'user',
          action: 'UPDATED',
        },
      }),
    ).not.toBeNull();
    expect((second.body as { status: string }).status).toBe('pending');
  });

  it('reads and writes preferences only for a hospital membership', async () => {
    const agent = await loginAs(staff.email, hospitalA.id);
    await agent
      .get(`${API}/me/preferences`)
      .query({ hospitalId: hospitalA.id })
      .expect(200)
      .expect((response) => {
        expect((response.body as { language: string }).language).toBe('en');
      });
    const updated = await agent
      .put(`${API}/me/preferences`)
      .query({ hospitalId: hospitalA.id })
      .send({
        language: 'th',
        defaultImagingMode: 'clinical',
        gallerySortOrder: 'oldest_first',
        notificationSettings: { email: false, inApp: true },
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      language: 'th',
      defaultImagingMode: 'clinical',
      gallerySortOrder: 'oldest_first',
      notificationSettings: { email: false, inApp: true },
    });
    await agent
      .put(`${API}/me/preferences`)
      .query({ hospitalId: hospitalA.id })
      .send({ defaultImagingMode: 'invalid' })
      .expect(400);
    await agent
      .put(`${API}/me/preferences`)
      .query({ hospitalId: hospitalA.id })
      .send({ gallerySortOrder: 'invalid' })
      .expect(400);

    await agent
      .put(`${API}/me/preferences`)
      .query({ hospitalId: hospitalB.id })
      .send({ language: 'th' })
      .expect(404);
    await agent
      .get(`${API}/me/preferences`)
      .query({ hospitalId: hospitalB.id })
      .expect(404);
  });

  it('keeps tags and hidden patients personal by user and hospital', async () => {
    const doctorAgent = await loginAs(doctor.email, hospitalA.id);
    const staffAgent = await loginAs(staff.email, hospitalA.id);

    const tagResponse = await doctorAgent
      .post(`${API}/tags`)
      .send({ name: 'Priority', color: 'red' })
      .expect(201);
    const tag = tagResponse.body as { id: string; tagName: string };
    await doctorAgent
      .post(`${API}/tags`)
      .send({ name: ' priority ', color: 'blue' })
      .expect(409);
    await doctorAgent
      .patch(`${API}/tags/${tag.id}`)
      .send({ color: 'orange' })
      .expect(200);

    await doctorAgent
      .put(`${API}/patients/${personalPatientA}/tags`)
      .send({ tagIds: [tag.id] })
      .expect(200);
    await doctorAgent
      .post(`${API}/patients/${personalPatientA}/hide`)
      .expect(201)
      .expect({ hidden: true });

    await doctorAgent
      .get(`${API}/patients`)
      .expect(200)
      .expect((response) => {
        const body = response.body as {
          items: Array<{ id: string }>;
        };
        expect(body.items.map(({ id }) => id)).not.toContain(personalPatientA);
      });
    const detail = await doctorAgent
      .get(`${API}/patients/${personalPatientA}`)
      .expect(200);
    expect(detail.body).toMatchObject({
      hidden: true,
      tags: [{ id: tag.id, name: 'Priority', color: 'orange' }],
    });
    await doctorAgent
      .post(`${API}/patients/${personalPatientA}/unhide`)
      .expect(201)
      .expect({ hidden: false });

    await staffAgent
      .get(`${API}/tags`)
      .expect(200)
      .expect((response) => {
        expect(response.body as unknown[]).toEqual([]);
      });
    await staffAgent
      .get(`${API}/patients/${personalPatientA}`)
      .expect(200)
      .expect((response) => {
        expect(response.body).toMatchObject({ hidden: false, tags: [] });
      });

    await doctorAgent.delete(`${API}/tags/${tag.id}`).expect(200);
    const afterDelete = await prisma.patient.findUniqueOrThrow({
      where: { id: personalPatientA },
    });
    expect(afterDelete.status).toBe('active');
    expect(
      await prisma.userTagAssignment.count({
        where: { userId: doctor.id, patientId: personalPatientA },
      }),
    ).toBe(0);

    await doctorAgent
      .post(`${API}/patients/${personalPatientB}/hide`)
      .expect(404);
    await doctorAgent
      .put(`${API}/patients/${personalPatientB}/tags`)
      .send({ tagIds: [] })
      .expect(404);
  });

  async function loginAs(email: string, hospitalId: string) {
    const agent = request.agent(app.getHttpServer());
    const choice = await agent
      .post(`${API}/auth/app/login`)
      .send({ identifier: email, password: PASSWORD })
      .expect(200);
    const login = choice.body as LoginChoice & {
      hospital?: { id: string };
    };
    if (login.loginTicket) {
      await agent
        .post(`${API}/auth/select-hospital`)
        .send({ loginTicket: login.loginTicket, hospitalId })
        .expect(200);
    } else if (login.hospital?.id !== hospitalId) {
      throw new Error('Login did not select the expected hospital');
    }
    return agent;
  }

  async function createUser(
    label: string,
    memberships: Array<{
      hospitalId: string;
      role: string;
      email: string;
    }>,
    personal: {
      identityType?: 'passport' | 'thai_national_id';
      identityNumber?: string;
      license?: string;
    } = {},
  ): Promise<CreatedUser> {
    const userId = randomUUID();
    const user = await prisma.user.create({
      data: {
        id: userId,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        firstName: label,
        lastName: 'AccountTest',
        gender: 'other',
        identityDocumentType: personal.identityType ?? null,
        identityDocumentNumberEncrypted: personal.identityNumber
          ? encryptIdentityDocument(personal.identityNumber, IDENTITY_KEY)
          : null,
        identityDocumentNumberHash: personal.identityNumber
          ? hashIdentityDocument(personal.identityNumber, IDENTITY_KEY)
          : null,
        medicalLicenseNumber: personal.license ?? null,
      },
      select: { id: true },
    });
    createdUserIds.push(user.id);
    const hospitalEmails: Record<string, string> = {};
    for (const membership of memberships) {
      const emailAddress = await prisma.userEmailAddress.create({
        data: { userId, email: membership.email },
      });
      const createdMembership = await prisma.hospitalMembership.create({
        data: {
          userId,
          hospitalId: membership.hospitalId,
          emailAddressId: emailAddress.id,
        },
      });
      await prisma.membershipRole.create({
        data: {
          membershipId: createdMembership.id,
          role: membership.role,
          grantedBy: userId,
        },
      });
      hospitalEmails[membership.hospitalId] = membership.email;
    }
    return {
      id: user.id,
      email: memberships[0].email,
      hospitalEmails,
    };
  }

  function tokenFromEmail(index: number): string {
    const email = sendEmailChangeConfirmation.mock.calls[index]?.[0];
    if (!email) throw new Error('Expected email confirmation to be sent');
    const token = new URL(email.confirmationLink).searchParams.get('token');
    if (!token) throw new Error('Confirmation email did not contain a token');
    return token;
  }
});

function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomUUID()}@example.test`;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
