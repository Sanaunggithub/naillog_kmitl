import { PrismaClient, UserStatus, HospitalRole } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();
const DEVELOPMENT_PASSWORD = 'Password123';
const TERMS_VERSION = '0.4';

type AccountData = {
  firstName: string;
  lastName: string;
  status?: UserStatus;
  nationalId?: string;
  medicalLicenseNumber?: string;
};

async function ensureAccount(
  email: string,
  data: AccountData,
  passwordHash: string,
) {
  const foundEmail = await prisma.userEmail.findFirst({
    where: { email },
    include: { account: true },
  });
  const status = data.status ?? UserStatus.ACTIVE;
  const accountData = {
    ...data,
    status,
    passwordHash,
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: new Date(),
  };

  if (foundEmail) {
    const account = await prisma.userAccount.update({
      where: { id: foundEmail.accountId },
      data: accountData,
    });
    const emailRecord = await prisma.userEmail.findUniqueOrThrow({
      where: { id: foundEmail.id },
    });
    return { account, emailRecord };
  }

  const account = await prisma.userAccount.create({ data: accountData });
  const emailRecord = await prisma.userEmail.create({
    data: { accountId: account.id, email },
  });
  return { account, emailRecord };
}

async function ensureEmail(accountId: string, email: string) {
  const found = await prisma.userEmail.findFirst({ where: { email } });
  if (found && found.accountId !== accountId) {
    throw new Error(
      `Seed email ${email} is already assigned to another account`,
    );
  }
  if (found) return found;
  return prisma.userEmail.create({ data: { accountId, email } });
}

async function ensureHospital(name: string, address: string) {
  const found = await prisma.hospital.findFirst({
    where: { name, deletedAt: null },
  });
  if (found) return found;
  return prisma.hospital.create({ data: { name, address } });
}

async function ensurePublishedConsent(hospitalId: string, authorId: string) {
  const found = await prisma.consentStatementVersion.findUnique({
    where: { hospitalId_versionNumber: { hospitalId, versionNumber: 1 } },
  });
  if (found) return found;
  return prisma.consentStatementVersion.create({
    data: {
      hospitalId,
      versionNumber: 1,
      status: 'PUBLISHED',
      textTh: 'ข้าพเจ้ายินยอมให้บันทึกและจัดเก็บภาพเล็บเพื่อประกอบการดูแลรักษา',
      textEn:
        'I consent to nail photographs being recorded and stored for my care.',
      effectiveDate: new Date('2026-01-01T00:00:00.000Z'),
      authorId,
    },
  });
}

async function ensureMembership(
  accountId: string,
  hospitalId: string,
  userEmailId: string,
  grantorId: string,
  roles: HospitalRole[],
) {
  const membership = await prisma.hospitalMembership.upsert({
    where: { accountId_hospitalId: { accountId, hospitalId } },
    create: { accountId, hospitalId, userEmailId },
    update: { userEmailId },
  });

  for (const role of roles) {
    await prisma.membershipRole.upsert({
      where: { membershipId_role: { membershipId: membership.id, role } },
      create: { membershipId: membership.id, role, grantedBy: grantorId },
      update: { grantedBy: grantorId },
    });
  }
}

async function ensurePatient(
  hospitalId: string,
  hn: string,
  firstName: string,
  lastName: string,
  createdBy: string,
) {
  const found = await prisma.patient.findFirst({
    where: { hospitalId, hn, deletedAt: null },
  });
  if (found) return found;
  return prisma.patient.create({
    data: { hospitalId, hn, firstName, lastName, createdBy },
  });
}

async function main() {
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
  const hospitalA = await ensureHospital('Naillog Hospital A', 'Bangkok');
  const hospitalB = await ensureHospital('Naillog Hospital B', 'Nonthaburi');

  await Promise.all([
    ensurePublishedConsent(hospitalA.id, sysadmin.account.id),
    ensurePublishedConsent(hospitalB.id, sysadmin.account.id),
  ]);
  await prisma.systemAdmin.upsert({
    where: { accountId: sysadmin.account.id },
    create: {
      accountId: sysadmin.account.id,
      userEmailId: sysadmin.emailRecord.id,
      grantedBy: sysadmin.account.id,
    },
    update: { userEmailId: sysadmin.emailRecord.id },
  });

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
  const multiEmailB = await ensureEmail(
    multiUser.account.id,
    'multi-b@naillog.test',
  );
  await ensureAccount(
    'disabled@naillog.test',
    {
      firstName: 'Disabled',
      lastName: 'User',
      status: UserStatus.DISABLED,
      nationalId: 'SEED-DISABLED-ID',
    },
    passwordHash,
  );

  await Promise.all([
    ensureMembership(
      adminA.account.id,
      hospitalA.id,
      adminA.emailRecord.id,
      sysadmin.account.id,
      [HospitalRole.HOSPITAL_ADMIN],
    ),
    ensureMembership(
      doctorA.account.id,
      hospitalA.id,
      doctorA.emailRecord.id,
      sysadmin.account.id,
      [HospitalRole.DOCTOR],
    ),
    ensureMembership(
      staffA.account.id,
      hospitalA.id,
      staffA.emailRecord.id,
      sysadmin.account.id,
      [HospitalRole.HOSPITAL_STAFF],
    ),
    ensureMembership(
      multiUser.account.id,
      hospitalA.id,
      multiUser.emailRecord.id,
      sysadmin.account.id,
      [HospitalRole.DOCTOR],
    ),
    ensureMembership(
      multiUser.account.id,
      hospitalB.id,
      multiEmailB.id,
      sysadmin.account.id,
      [HospitalRole.DOCTOR, HospitalRole.HOSPITAL_ADMIN],
    ),
  ]);

  // BR-12: The same HN is valid at different hospitals.
  await Promise.all([
    ensurePatient(
      hospitalA.id,
      'A-001',
      'Patient',
      'Alpha',
      doctorA.account.id,
    ),
    ensurePatient(
      hospitalA.id,
      'SHARED-001',
      'Patient',
      'Shared A',
      doctorA.account.id,
    ),
    ensurePatient(
      hospitalB.id,
      'SHARED-001',
      'Patient',
      'Shared B',
      multiUser.account.id,
    ),
  ]);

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
