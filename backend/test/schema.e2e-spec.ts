import { randomUUID } from 'node:crypto';
import { ActorRole, PrismaClient, UserStatus } from '@prisma/client';

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL must point to an isolated schema test database',
  );
}

const prisma = new PrismaClient();
const suffix = randomUUID();
const passwordHash = 'schema-test-hash';
const email = `schema-test-${suffix}@naillog.test`;
const nationalId = `schema-test-id-${suffix}`;
const license = `schema-test-license-${suffix}`;
const hospitalNameA = `Schema Test A ${suffix}`;
const hospitalNameB = `Schema Test B ${suffix}`;
const extraAccountIds: string[] = [];

describe('Database schema acceptance rules', () => {
  let originalAccountId: string;
  let duplicateAccountId: string;
  let hospitalAId: string;
  let hospitalBId: string;

  beforeAll(async () => {
    const [account, hospitalA, hospitalB] = await Promise.all([
      prisma.userAccount.create({
        data: {
          firstName: 'Schema',
          lastName: 'Original',
          nationalId,
          medicalLicenseNumber: license,
          passwordHash,
        },
      }),
      prisma.hospital.create({ data: { name: hospitalNameA } }),
      prisma.hospital.create({ data: { name: hospitalNameB } }),
    ]);
    originalAccountId = account.id;
    hospitalAId = hospitalA.id;
    hospitalBId = hospitalB.id;
    await prisma.userEmail.create({
      data: { accountId: account.id, email },
    });
  });

  it('rejects duplicate active email, national ID, and license; permits them after disable', async () => {
    const anotherAccount = await prisma.userAccount.create({
      data: {
        firstName: 'Schema',
        lastName: 'Duplicate',
        passwordHash,
      },
    });
    extraAccountIds.push(anotherAccount.id);

    await expect(
      prisma.userEmail.create({
        data: {
          accountId: anotherAccount.id,
          email: `SCHEMA-TEST-${suffix}@naillog.test`,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await expect(
      prisma.userAccount.create({
        data: {
          firstName: 'Duplicate',
          lastName: 'National ID',
          nationalId,
          passwordHash,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await expect(
      prisma.userAccount.create({
        data: {
          firstName: 'Duplicate',
          lastName: 'License',
          medicalLicenseNumber: license,
          passwordHash,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await prisma.userAccount.update({
      where: { id: originalAccountId },
      data: { status: UserStatus.DISABLED },
    });
    await expect(
      prisma.userEmail.findFirst({
        where: { accountId: originalAccountId, email },
      }),
    ).resolves.toMatchObject({ isActive: false });

    const replacement = await prisma.userAccount.create({
      data: {
        firstName: 'Schema',
        lastName: 'Replacement',
        nationalId,
        medicalLicenseNumber: license,
        passwordHash,
      },
    });
    duplicateAccountId = replacement.id;
    await expect(
      prisma.userEmail.create({
        data: { accountId: replacement.id, email },
      }),
    ).resolves.toMatchObject({ isActive: true });
  });

  it('allows the same HN at different hospitals but rejects it within one hospital', async () => {
    const hn = `SHARED-${suffix}`;
    await prisma.patient.createMany({
      data: [
        {
          hospitalId: hospitalAId,
          hn,
          firstName: 'Patient',
          lastName: 'A',
          createdBy: originalAccountId,
        },
        {
          hospitalId: hospitalBId,
          hn,
          firstName: 'Patient',
          lastName: 'B',
          createdBy: originalAccountId,
        },
      ],
    });

    await expect(
      prisma.patient.create({
        data: {
          hospitalId: hospitalAId,
          hn,
          firstName: 'Duplicate',
          lastName: 'Patient',
          createdBy: originalAccountId,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('rejects UPDATE and DELETE on audit_log', async () => {
    const entry = await prisma.auditLog.create({
      data: {
        role: ActorRole.DOCTOR,
        action: 'SCHEMA_TEST',
        itemType: 'schema_test',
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
      await prisma.patient.deleteMany({
        where: { hospitalId: { in: [hospitalAId, hospitalBId] } },
      });
      await prisma.hospital.deleteMany({
        where: { id: { in: [hospitalAId, hospitalBId] } },
      });
    }

    const accountIds = [
      originalAccountId,
      duplicateAccountId,
      ...extraAccountIds,
    ].filter((id): id is string => Boolean(id));
    if (accountIds.length) {
      await prisma.userAccount.deleteMany({
        where: { id: { in: accountIds } },
      });
    }
    await prisma.$disconnect();
  });
});
