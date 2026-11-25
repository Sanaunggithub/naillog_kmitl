import { PrismaClient } from '@prisma/client';

const expectedSeedMembershipCounts = new Map([
  ['sysadmin@naillog.test', 0],
  ['admin-a@naillog.test', 1],
  ['doctor-a@naillog.test', 1],
  ['staff-a@naillog.test', 1],
  ['multi-a@naillog.test', 2],
]);

export default async function checkSeedMembershipCounts(): Promise<void> {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error('TEST_DATABASE_URL is required for the E2E cleanup guard');
  }
  const prisma = new PrismaClient({
    datasources: { db: { url: testDatabaseUrl } },
  });
  try {
    const violations: string[] = [];
    for (const [email, expectedCount] of expectedSeedMembershipCounts) {
      const emailAddress = await prisma.userEmailAddress.findFirst({
        where: { email },
        select: { userId: true },
      });
      if (!emailAddress) {
        violations.push(`${email} is missing`);
        continue;
      }
      const actualCount = await prisma.hospitalMembership.count({
        where: { userId: emailAddress.userId },
      });
      if (actualCount > expectedCount) {
        violations.push(
          `${email} has ${actualCount} memberships; seed expects ${expectedCount}`,
        );
      }
    }
    if (violations.length) {
      throw new Error(
        `E2E cleanup left seeded memberships behind:\n${violations.join('\n')}`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}
