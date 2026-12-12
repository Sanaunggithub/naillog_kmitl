import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { photoFixture } from './photo-fixture';

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL must point to an isolated schema test database',
  );
}

const prisma = new PrismaClient();
const suffix = randomUUID();
const passwordHash = 'schema-test-hash';
const email = `schema-test-${suffix}@naillog.test`;
const identityNumber = `schema-test-id-${suffix}`;
const identityKey = process.env.NATIONAL_ID_HASH_KEY;
if (!identityKey) {
  throw new Error(
    'NATIONAL_ID_HASH_KEY must be set for schema acceptance tests',
  );
}
const identityHash = hashIdentityDocument(identityNumber, identityKey);
const license = `license-${suffix.slice(0, 20)}`;
const hospitalNameA = `Schema Test A ${suffix}`;
const hospitalNameB = `Schema Test B ${suffix}`;
const extraUserIds: string[] = [];

describe('Database schema acceptance rules', () => {
  let originalUserId: string;
  let duplicateUserId: string;
  let hospitalAId: string;
  let hospitalBId: string;

  beforeAll(async () => {
    const [user, hospitalA, hospitalB] = await Promise.all([
      prisma.user.create({
        data: {
          firstName: 'Schema',
          lastName: 'Original',
          identityDocumentNumberHash: identityHash,
          medicalLicenseNumber: license,
          passwordHash,
        },
      }),
      prisma.hospital.create({
        data: {
          nameEn: hospitalNameA,
          address: 'Test address A',
          phoneNumber: '+6620000003',
        },
      }),
      prisma.hospital.create({
        data: {
          nameEn: hospitalNameB,
          address: 'Test address B',
          phoneNumber: '+6620000004',
        },
      }),
    ]);
    originalUserId = user.id;
    hospitalAId = hospitalA.id;
    hospitalBId = hospitalB.id;
    const emailAddress = await prisma.userEmailAddress.create({
      data: { userId: user.id, email },
    });
    await prisma.hospitalMembership.create({
      data: {
        userId: user.id,
        hospitalId: hospitalA.id,
        emailAddressId: emailAddress.id,
      },
    });
  });

  it('rejects duplicate active email, identity number, and license; permits them after disable', async () => {
    const anotherUser = await prisma.user.create({
      data: {
        firstName: 'Schema',
        lastName: 'Duplicate',
        passwordHash,
      },
    });
    extraUserIds.push(anotherUser.id);

    await expect(
      prisma.userEmailAddress.create({
        data: {
          userId: anotherUser.id,
          email: `SCHEMA-TEST-${suffix}@naillog.test`,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await expect(
      prisma.user.create({
        data: {
          firstName: 'Duplicate',
          lastName: 'Identity',
          identityDocumentNumberHash: identityHash,
          passwordHash,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await expect(
      prisma.user.create({
        data: {
          firstName: 'Duplicate',
          lastName: 'License',
          medicalLicenseNumber: license,
          passwordHash,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await prisma.user.update({
      where: { id: originalUserId },
      data: { status: 'disabled' },
    });
    await expect(
      prisma.userEmailAddress.findFirst({
        where: { userId: originalUserId, email },
      }),
    ).resolves.toMatchObject({ isUserActive: false });

    const replacement = await prisma.user.create({
      data: {
        firstName: 'Schema',
        lastName: 'Replacement',
        identityDocumentNumberHash: identityHash,
        medicalLicenseNumber: license,
        passwordHash,
      },
    });
    duplicateUserId = replacement.id;
    await expect(
      prisma.userEmailAddress.create({
        data: { userId: replacement.id, email },
      }),
    ).resolves.toMatchObject({ isUserActive: true });
  });

  it('allows the same HN across hospitals, compares HNs case-insensitively, and releases a deleted HN', async () => {
    const patientHn = `SHARED-${suffix.slice(0, 10)}`;
    const patients = await prisma.patient.createManyAndReturn({
      data: [
        {
          hospitalId: hospitalAId,
          patientHn,
          firstName: 'Patient',
          lastName: 'A',
          createdBy: originalUserId,
          createdByRole: 'doctor',
        },
        {
          hospitalId: hospitalBId,
          patientHn,
          firstName: 'Patient',
          lastName: 'B',
          createdBy: originalUserId,
          createdByRole: 'doctor',
        },
      ],
    });

    await expect(
      prisma.photoLog.create({
        data: {
          hospitalId: hospitalAId,
          patientId: patients[1].id,
          capturedAt: new Date(),
          capturedBy: originalUserId,
          capturedByRole: 'doctor',
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          patientHn: `invalid/${suffix.slice(0, 10)}`,
          firstName: 'Invalid',
          lastName: 'HN',
          createdBy: originalUserId,
          createdByRole: 'doctor',
        },
      }),
    ).rejects.toThrow(/patients_hn_format_check/);

    await expect(
      prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          patientHn: patientHn.toLowerCase(),
          firstName: 'Duplicate',
          lastName: 'Patient',
          createdBy: originalUserId,
          createdByRole: 'doctor',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await prisma.patient.update({
      where: { id: patients[0].id },
      data: {
        status: 'deleted',
        deletedAt: new Date(),
        deletedBy: originalUserId,
      },
    });
    await expect(
      prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          patientHn: patientHn.toLowerCase(),
          firstName: 'Replacement',
          lastName: 'Patient',
          createdBy: originalUserId,
          createdByRole: 'doctor',
        },
      }),
    ).resolves.toMatchObject({ hospitalId: hospitalAId });
  });

  it('allows only one published consent version per hospital and requires both translations', async () => {
    const createVersion = async (versionNumber: string) => {
      const version = await prisma.consentStatementVersion.create({
        data: {
          hospitalId: hospitalAId,
          versionNumber,
          authoredBy: originalUserId,
        },
      });
      await prisma.consentStatementTranslation.createMany({
        data: [
          {
            consentStatementVersionId: version.id,
            languageCode: 'th',
            statementText: 'ข้อความยินยอม',
          },
          {
            consentStatementVersionId: version.id,
            languageCode: 'en',
            statementText: 'Consent text',
          },
        ],
      });
      return version;
    };

    const missingTranslations = await prisma.consentStatementVersion.create({
      data: {
        hospitalId: hospitalAId,
        versionNumber: `0-${suffix.slice(0, 20)}`,
        authoredBy: originalUserId,
      },
    });
    await expect(
      prisma.consentStatementVersion.update({
        where: { id: missingTranslations.id },
        data: {
          status: 'published',
          publishedBy: originalUserId,
          publishedAt: new Date(),
        },
      }),
    ).rejects.toThrow(
      /both Thai and English consent translations are required/,
    );

    const first = await createVersion(`1-${suffix.slice(0, 20)}`);
    await prisma.consentStatementVersion.update({
      where: { id: first.id },
      data: {
        status: 'published',
        publishedBy: originalUserId,
        publishedAt: new Date(),
      },
    });
    await expect(
      prisma.consentStatementTranslation.updateMany({
        where: { consentStatementVersionId: first.id },
        data: { statementText: 'Changed after publication' },
      }),
    ).rejects.toThrow(
      /translations of published consent statements are immutable/,
    );
    await expect(
      prisma.consentStatementVersion.update({
        where: { id: first.id },
        data: { effectiveAt: new Date() },
      }),
    ).rejects.toThrow(/published consent statement versions are immutable/);

    const second = await createVersion(`2-${suffix.slice(0, 20)}`);
    await expect(
      prisma.consentStatementVersion.update({
        where: { id: second.id },
        data: {
          status: 'published',
          publishedBy: originalUserId,
          publishedAt: new Date(),
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('enforces photo digit and tag name checks', async () => {
    const patient = await prisma.patient.create({
      data: {
        hospitalId: hospitalAId,
        patientHn: `DIGIT-${suffix.slice(0, 10)}`,
        firstName: 'Patient',
        lastName: 'Digit',
        createdBy: originalUserId,
        createdByRole: 'doctor',
      },
    });
    const photoLog = await prisma.photoLog.create({
      data: {
        hospitalId: hospitalAId,
        patientId: patient.id,
        capturedAt: new Date(),
        capturedBy: originalUserId,
        capturedByRole: 'doctor',
      },
    });

    await expect(
      prisma.photo.create({
        data: await photoFixture(prisma, {
          hospitalId: hospitalAId,
          patientId: patient.id,
          photoLogId: photoLog.id,
          area: 'left_hand',
          digit: 0,
          mode: 'clinical',
          takenAt: new Date(),
          source: 'camera',
          capturedBy: originalUserId,
          capturedByRole: 'doctor',
          originalFileKey: 'schema-test/photo.jpg',
        }),
      }),
    ).rejects.toThrow(/photos_digit_check/);

    await expect(
      prisma.userTag.create({
        data: {
          userId: originalUserId,
          hospitalId: hospitalAId,
          tagName: 'x'.repeat(31),
          color: 'blue',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2000' });
  });

  it('rejects UPDATE and DELETE on audit_logs', async () => {
    const entry = await prisma.auditLog.create({
      data: {
        roleAtTime: 'doctor',
        action: 'SCHEMA_TEST',
        itemType: 'schema_test',
        interface: 'app',
      },
    });

    await expect(
      prisma.auditLog.update({
        where: { id: entry.id },
        data: { action: 'MUTATED' },
      }),
    ).rejects.toThrow(/append-only/);
    await expect(
      prisma.auditLog.delete({ where: { id: entry.id } }),
    ).rejects.toThrow(/append-only/);
  });

  afterAll(async () => {
    if (hospitalAId && hospitalBId) {
      const hospitalIds = [hospitalAId, hospitalBId];
      await prisma.photo.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.note.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.photoLog.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.patientConsent.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.patientPhoto.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.patientDiagnosisHistory.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.userTagAssignment.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.userHiddenPatient.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.patient.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.consentStatementVersion.updateMany({
        where: { hospitalId: { in: hospitalIds }, status: 'published' },
        data: { status: 'superseded', supersededAt: new Date() },
      });
      await prisma.consentStatementTranslation.deleteMany({
        where: { version: { hospitalId: { in: hospitalIds } } },
      });
      await prisma.consentStatementVersion.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.membershipRole.deleteMany({
        where: { membership: { hospitalId: { in: hospitalIds } } },
      });
      await prisma.hospitalMembership.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.userNotification.deleteMany({
        where: { hospitalId: { in: hospitalIds } },
      });
      await prisma.hospital.deleteMany({
        where: { id: { in: hospitalIds } },
      });
    }

    const userIds = [originalUserId, duplicateUserId, ...extraUserIds].filter(
      (id): id is string => Boolean(id),
    );
    if (userIds.length) {
      await prisma.userEmailAddress.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.$disconnect();
  });
});
