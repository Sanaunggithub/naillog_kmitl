import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { Client } from 'minio';
import { hashIdentityDocument } from '../src/common/identity-hash';
import { encryptIdentityDocument } from '../src/common/identity-encryption';

const prisma = new PrismaClient();
const DEVELOPMENT_PASSWORD = 'Password123';
const TERMS_VERSION = '0.4';

type AccountData = {
  firstName: string;
  lastName: string;
  status?: 'active' | 'disabled';
  nationalId?: string;
  medicalLicenseNumber?: string;
};

const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

function createSeedStorageClient() {
  const endpointValue = process.env.MINIO_ENDPOINT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_BUCKET;

  if (!endpointValue || !accessKey || !secretKey || !bucket) {
    throw new Error(
      'MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, and MINIO_BUCKET are required',
    );
  }

  const endpoint = new URL(endpointValue);
  if (!['http:', 'https:'].includes(endpoint.protocol)) {
    throw new Error('MINIO_ENDPOINT must be an absolute HTTP(S) URL');
  }

  return {
    bucket,
    client: new Client({
      endPoint: endpoint.hostname,
      port: endpoint.port
        ? Number(endpoint.port)
        : endpoint.protocol === 'https:'
          ? 443
          : 80,
      useSSL: endpoint.protocol === 'https:',
      accessKey,
      secretKey,
      region: process.env.MINIO_REGION ?? 'us-east-1',
    }),
  };
}

async function syncSeedConsentStorage(): Promise<void> {
  let uploaded = 0;
  let skipped = 0;
  let failed = 0;

  try {
    const storage = createSeedStorageClient();
    if (!(await storage.client.bucketExists(storage.bucket))) {
      await storage.client.makeBucket(storage.bucket);
    }

    const consents = await prisma.patientConsent.findMany({
      where: { signatureFileKey: { startsWith: 'seed/' } },
      select: { signatureFileKey: true },
    });
    const keys = [
      ...new Set(
        consents
          .map((consent) => consent.signatureFileKey)
          .filter((key): key is string => Boolean(key)),
      ),
    ];

    for (const key of keys) {
      try {
        await storage.client.statObject(storage.bucket, key);
        skipped += 1;
      } catch (error) {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? String(error.code)
            : '';
        const statusCode =
          typeof error === 'object' && error !== null && 'statusCode' in error
            ? Number(error.statusCode)
            : 0;
        if (
          ['NoSuchKey', 'NotFound', 'NoSuchObject'].includes(code) ||
          statusCode === 404
        ) {
          try {
            await storage.client.putObject(
              storage.bucket,
              key,
              PLACEHOLDER_PNG,
              PLACEHOLDER_PNG.byteLength,
              { 'Content-Type': 'image/png' },
            );
            uploaded += 1;
          } catch (putError) {
            failed += 1;
            console.warn(
              `Warning: failed to upload seed consent object ${key}: ${putError instanceof Error ? putError.message : String(putError)}`,
            );
          }
        } else {
          failed += 1;
          console.warn(
            `Warning: MinIO is unreachable or stat failed for ${key}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }
  } catch (error) {
    failed = 1;
    console.warn(
      `Warning: MinIO storage sync failed; seed continuing. ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  console.log(`Seed consent storage: uploaded ${uploaded}, skipped ${skipped}, failed ${failed}`);
}

function hashIdentifier(identifier: string) {
  const key = process.env.NATIONAL_ID_HASH_KEY;
  if (!key || key.length < 32) {
    throw new Error(
      'NATIONAL_ID_HASH_KEY must be set to at least 32 characters',
    );
  }
  return hashIdentityDocument(identifier, key);
}

function encryptIdentifier(identifier: string) {
  const key = process.env.NATIONAL_ID_HASH_KEY;
  if (!key || key.length < 32) {
    throw new Error(
      'NATIONAL_ID_HASH_KEY must be set to at least 32 characters',
    );
  }
  return encryptIdentityDocument(identifier, key);
}

async function ensureAccount(
  email: string,
  data: AccountData,
  passwordHash: string,
) {
  const foundEmail = await prisma.userEmailAddress.findFirst({
    where: { email },
    include: { user: true },
  });
  const accountData = {
    firstName: data.firstName,
    lastName: data.lastName,
    status: data.status ?? 'active',
    identityDocumentNumberHash: data.nationalId
      ? hashIdentifier(data.nationalId)
      : undefined,
    identityDocumentNumberEncrypted: data.nationalId
      ? encryptIdentifier(data.nationalId)
      : undefined,
    medicalLicenseNumber: data.medicalLicenseNumber,
    passwordHash,
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: new Date(),
  };

  if (foundEmail) {
    const user = await prisma.user.update({
      where: { id: foundEmail.userId },
      data: accountData,
    });
    return { user, emailAddress: foundEmail };
  }

  const user = await prisma.user.create({ data: accountData });
  const emailAddress = await prisma.userEmailAddress.create({
    data: { userId: user.id, email },
  });
  return { user, emailAddress };
}

async function ensureEmailAddress(userId: string, email: string) {
  const found = await prisma.userEmailAddress.findFirst({ where: { email } });
  if (found && found.userId !== userId) {
    throw new Error(`Seed email ${email} is already assigned to another user`);
  }
  if (found) return found;
  return prisma.userEmailAddress.create({ data: { userId, email } });
}

async function ensureHospital(
  nameEn: string,
  address: string,
  phoneNumber: string,
  createdBy: string,
) {
  const found = await prisma.hospital.findFirst({
    where: { nameEn, status: 'active' },
  });
  if (found) return found;
  return prisma.hospital.create({
    data: { nameEn, address, phoneNumber, createdBy },
  });
}

async function ensurePublishedConsent(hospitalId: string, authorId: string) {
  const found = await prisma.consentStatementVersion.findUnique({
    where: { hospitalId_versionNumber: { hospitalId, versionNumber: '1' } },
  });
  if (found) return found;

  const version = await prisma.consentStatementVersion.create({
    data: {
      hospitalId,
      versionNumber: '1',
      authoredBy: authorId,
    },
  });
  await prisma.consentStatementTranslation.createMany({
    data: [
      {
        consentStatementVersionId: version.id,
        languageCode: 'th',
        statementText: 'ข้าพเจ้ายินยอมให้บันทึกและจัดเก็บภาพเล็บเพื่อประกอบการดูแลรักษา',
      },
      {
        consentStatementVersionId: version.id,
        languageCode: 'en',
        statementText:
          'I consent to nail photographs being recorded and stored for my care.',
      },
    ],
  });
  return prisma.consentStatementVersion.update({
    where: { id: version.id },
    data: {
      status: 'published',
      effectiveAt: new Date('2026-01-01T00:00:00.000Z'),
      publishedBy: authorId,
      publishedAt: new Date(),
    },
  });
}

async function ensureSystemAdminGrant(userId: string, emailAddressId: string) {
  const grant = await prisma.systemAdminGrant.findFirst({
    where: { userId, revokedAt: null },
  });
  if (grant) return grant;
  return prisma.systemAdminGrant.create({
    data: { userId, emailAddressId, grantedBy: userId },
  });
}

async function ensureMembership(
  userId: string,
  hospitalId: string,
  emailAddressId: string,
  grantorId: string,
  roles: string[],
) {
  const membership = await prisma.hospitalMembership.upsert({
    where: { userId_hospitalId: { userId, hospitalId } },
    create: { userId, hospitalId, emailAddressId },
    update: { emailAddressId },
  });

  for (const role of roles) {
    const activeRole = await prisma.membershipRole.findFirst({
      where: { membershipId: membership.id, role, revokedAt: null },
    });
    if (!activeRole) {
      await prisma.membershipRole.create({
        data: { membershipId: membership.id, role, grantedBy: grantorId },
      });
    }
  }
}

async function ensurePatient(
  hospitalId: string,
  patientHn: string,
  firstName: string,
  lastName: string,
  createdBy: string,
) {
  const found = await prisma.patient.findFirst({
    where: { hospitalId, patientHn, status: 'active' },
  });
  if (found) return found;
  return prisma.patient.create({
    data: {
      hospitalId,
      patientHn,
      firstName,
      lastName,
      createdBy,
      createdByRole: 'doctor',
    },
  });
}

async function ensureValidPatientConsent(
  hospitalId: string,
  patientId: string,
  obtainedBy: string,
) {
  const signatureFileKey = `seed/hospitals/${hospitalId}/patients/${patientId}/consent-signature.png`;
  const found = await prisma.patientConsent.findFirst({
    where: { hospitalId, patientId, status: 'valid' },
  });
  if (found) {
    if (found.signatureFileKey !== signatureFileKey) {
      return prisma.patientConsent.update({
        where: { id: found.id },
        data: { signatureFileKey },
      });
    }
    return found;
  }

  const version = await prisma.consentStatementVersion.findFirstOrThrow({
    where: { hospitalId, status: 'published' },
    include: {
      translations: {
        where: { languageCode: 'en' },
        select: { statementText: true },
      },
    },
  });
  const statementText = version.translations[0]?.statementText;
  if (!statementText) {
    throw new Error('Published consent statement must include English text');
  }
  return prisma.patientConsent.create({
    data: {
      hospitalId,
      patientId,
      consentStatementVersionId: version.id,
      languageCode: 'en',
      exactStatementText: statementText,
      statementTextSha256: createHash('sha256')
        .update(statementText, 'utf8')
        .digest('hex'),
      signatureFileKey,
      signerName: 'Patient Alpha',
      signerRole: 'patient',
      obtainedBy,
      obtainedByRole: 'doctor',
      consentedAt: new Date('2026-01-01T00:00:00.000Z'),
      status: 'valid',
    },
  });
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Development seed is forbidden in production');
  }
  const passwordHash = await bcrypt.hash(DEVELOPMENT_PASSWORD, 12);
  const sysadmin = await ensureAccount(
    'sysadmin@naillog.test',
    {
      firstName: 'System',
      lastName: 'Administrator',
      nationalId: 'SEED-SYSADMIN-ID',
    },
    passwordHash,
  );
  const hospitalA = await ensureHospital(
    'Naillog Hospital A',
    'Bangkok',
    '+6620000001',
    sysadmin.user.id,
  );
  const hospitalB = await ensureHospital(
    'Naillog Hospital B',
    'Nonthaburi',
    '+6620000002',
    sysadmin.user.id,
  );

  await Promise.all([
    ensurePublishedConsent(hospitalA.id, sysadmin.user.id),
    ensurePublishedConsent(hospitalB.id, sysadmin.user.id),
    ensureSystemAdminGrant(sysadmin.user.id, sysadmin.emailAddress.id),
  ]);

  const adminA = await ensureAccount(
    'admin-a@naillog.test',
    { firstName: 'Admin', lastName: 'A', nationalId: 'SEED-ADMIN-A-ID' },
    passwordHash,
  );
  const doctorA = await ensureAccount(
    'doctor-a@naillog.test',
    {
      firstName: 'Doctor',
      lastName: 'A',
      nationalId: 'SEED-DOCTOR-A-ID',
      medicalLicenseNumber: 'SEED-LICENSE-A',
    },
    passwordHash,
  );
  const staffA = await ensureAccount(
    'staff-a@naillog.test',
    { firstName: 'Staff', lastName: 'A', nationalId: 'SEED-STAFF-A-ID' },
    passwordHash,
  );
  const multiUser = await ensureAccount(
    'multi-a@naillog.test',
    {
      firstName: 'Multi',
      lastName: 'Hospital',
      nationalId: 'SEED-MULTI-ID',
      medicalLicenseNumber: 'SEED-MULTI-LICENSE',
    },
    passwordHash,
  );
  const multiEmailB = await ensureEmailAddress(
    multiUser.user.id,
    'multi-b@naillog.test',
  );
  await ensureAccount(
    'disabled@naillog.test',
    {
      firstName: 'Disabled',
      lastName: 'User',
      status: 'disabled',
      nationalId: 'SEED-DISABLED-ID',
    },
    passwordHash,
  );

  await Promise.all([
    ensureMembership(
      adminA.user.id,
      hospitalA.id,
      adminA.emailAddress.id,
      sysadmin.user.id,
      ['hospital_admin'],
    ),
    ensureMembership(
      doctorA.user.id,
      hospitalA.id,
      doctorA.emailAddress.id,
      sysadmin.user.id,
      ['doctor'],
    ),
    ensureMembership(
      staffA.user.id,
      hospitalA.id,
      staffA.emailAddress.id,
      sysadmin.user.id,
      ['hospital_staff'],
    ),
    ensureMembership(
      multiUser.user.id,
      hospitalA.id,
      multiUser.emailAddress.id,
      sysadmin.user.id,
      ['doctor'],
    ),
    ensureMembership(
      multiUser.user.id,
      hospitalB.id,
      multiEmailB.id,
      sysadmin.user.id,
      ['doctor', 'hospital_admin'],
    ),
  ]);

  // BR-12: The same HN is valid at different hospitals.
  const patientAlpha = await ensurePatient(
    hospitalA.id,
    'A-001',
    'Patient',
    'Alpha',
    doctorA.user.id,
  );
  await ensureValidPatientConsent(
    hospitalA.id,
    patientAlpha.id,
    doctorA.user.id,
  );

  await Promise.all([
    ensurePatient(
      hospitalA.id,
      'SHARED-001',
      'Patient',
      'Shared A',
      doctorA.user.id,
    ),
    ensurePatient(
      hospitalB.id,
      'SHARED-001',
      'Patient',
      'Shared B',
      multiUser.user.id,
    ),
  ]);

  await syncSeedConsentStorage();

  console.log(
    `Seeded development data. Development-only password: ${DEVELOPMENT_PASSWORD}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error('Database seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
