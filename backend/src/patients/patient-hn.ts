import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';

/**
 * Automatic patient HNs look like 000123-69: a running number per hospital (never reset)
 * and the last two digits of the Thai Buddhist year in Asia/Bangkok. A hyphen is used
 * because the approved schema allows only letters, digits and hyphens (BR-12).
 */
export const AUTO_HN_SQL_PATTERN = '^[0-9]{6,}-[0-9]{2}$';
const HN_DIGITS = 6;

/** "69" for 2026 (B.E. 2569), using the calendar year in Bangkok (BR-16). */
export function thaiYearSuffix(now: Date = new Date()): string {
  const year = Number(
    new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      timeZone: 'Asia/Bangkok',
    }).format(now),
  );
  return String((year + 543) % 100).padStart(2, '0');
}

export function formatAutoHn(sequence: number, yearSuffix: string): string {
  return `${String(sequence).padStart(HN_DIGITS, '0')}-${yearSuffix}`;
}

type RawQueryClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * The next automatic HN for a hospital. Deleted patients count too, so a number is
 * never reused. Call lockAutoHn first inside the transaction that saves the patient.
 */
export async function nextAutoHn(
  db: RawQueryClient,
  hospitalId: string,
  now: Date = new Date(),
): Promise<string> {
  const [row] = await db.$queryRaw<{ last: bigint | null }[]>(Prisma.sql`
    SELECT MAX(split_part(patient_hn, '-', 1)::bigint) AS last
    FROM patients
    WHERE hospital_id = ${hospitalId}::uuid
      AND patient_hn ~ ${AUTO_HN_SQL_PATTERN}
  `);
  return formatAutoHn(Number(row?.last ?? 0) + 1, thaiYearSuffix(now));
}

/** Serialises HN assignment per hospital until the transaction ends. */
export async function lockAutoHn(db: RawQueryClient, hospitalId: string) {
  const lockId = BigInt(
    `0x${createHash('sha256').update(`patient-hn:${hospitalId}`).digest('hex').slice(0, 15)}`,
  );
  await db.$queryRaw`SELECT pg_advisory_xact_lock(${lockId}) IS NULL`;
}
