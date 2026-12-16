import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';

/**
 * Automatic patient HNs are a running number per hospital (never reset), padded to six
 * digits: 000123. Earlier automatic HNs carried a Thai-year suffix (000123-69); they are
 * kept as they are and still count, so the sequence continues after them (BR-12).
 * Typed all-digit HNs count too, so an automatic HN never clashes with one.
 */
export const AUTO_HN_SQL_PATTERN = '^[0-9]{6,}(-[0-9]{2})?$';
const HN_DIGITS = 6;

export function formatAutoHn(sequence: number): string {
  return String(sequence).padStart(HN_DIGITS, '0');
}

type RawQueryClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * The next automatic HN for a hospital. Deleted patients count too, so a number is
 * never reused. Call lockAutoHn first inside the transaction that saves the patient.
 */
export async function nextAutoHn(
  db: RawQueryClient,
  hospitalId: string,
): Promise<string> {
  const [row] = await db.$queryRaw<{ last: bigint | null }[]>(Prisma.sql`
    SELECT MAX(split_part(patient_hn, '-', 1)::bigint) AS last
    FROM patients
    WHERE hospital_id = ${hospitalId}::uuid
      AND patient_hn ~ ${AUTO_HN_SQL_PATTERN}
  `);
  return formatAutoHn(Number(row?.last ?? 0) + 1);
}

/** Serialises HN assignment per hospital until the transaction ends. */
export async function lockAutoHn(db: RawQueryClient, hospitalId: string) {
  const lockId = BigInt(
    `0x${createHash('sha256').update(`patient-hn:${hospitalId}`).digest('hex').slice(0, 15)}`,
  );
  await db.$queryRaw`SELECT pg_advisory_xact_lock(${lockId}) IS NULL`;
}
