import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';

const PERF_DATABASE = 'naillog_perf';
const MAX_SEARCH_MS = 2_000;
const PATIENT_COUNT = 10_000;
const NOTES_PER_PATIENT = 10;

async function main(): Promise<void> {
  const configuredUrl = process.env.DATABASE_URL;
  if (!configuredUrl) throw new Error('DATABASE_URL is required');

  const sourceUrl = new URL(configuredUrl);
  const maintenanceUrl = new URL(configuredUrl);
  maintenanceUrl.pathname = '/postgres';
  maintenanceUrl.searchParams.delete('schema');

  const maintenance = new PrismaClient({
    datasources: { db: { url: maintenanceUrl.toString() } },
  });
  let databaseCreated = false;
  let perf: PrismaClient | undefined;

  try {
    await maintenance.$connect();
    const existing = await maintenance.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1 FROM pg_database WHERE datname = ${PERF_DATABASE}
      ) AS exists
    `;
    if (existing[0]?.exists) {
      throw new Error(
        `${PERF_DATABASE} already exists; refusing to overwrite a database this run did not create`,
      );
    }

    await maintenance.$executeRawUnsafe(`CREATE DATABASE "${PERF_DATABASE}"`);
    databaseCreated = true;

    const perfUrl = new URL(configuredUrl);
    perfUrl.pathname = `/${PERF_DATABASE}`;
    perfUrl.searchParams.delete('schema');
    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: perfUrl.toString() },
      stdio: 'inherit',
    });

    perf = new PrismaClient({
      datasources: { db: { url: perfUrl.toString() } },
    });
    await perf.$connect();
    await populate(perf);
    await runSearches(perf);
  } finally {
    await perf?.$disconnect();
    if (databaseCreated) {
      await maintenance.$executeRawUnsafe(
        `DROP DATABASE "${PERF_DATABASE}" WITH (FORCE)`,
      );
      console.log(`Dropped temporary database ${PERF_DATABASE}`);
    }
    await maintenance.$disconnect();
  }
}

async function populate(prisma: PrismaClient): Promise<void> {
  const userId = randomUUID();
  const hospitalId = randomUUID();
  const emailId = randomUUID();
  const membershipId = randomUUID();

  await prisma.$executeRaw`
    INSERT INTO users (id, password_hash, first_name, last_name)
    VALUES (${userId}::uuid, 'performance-only', 'Perf', 'Search')
  `;
  await prisma.$executeRaw`
    INSERT INTO hospitals (id, name_en, address, phone_number, created_by)
    VALUES (${hospitalId}::uuid, 'Search performance', 'Temporary benchmark', '+6600000000', ${userId}::uuid)
  `;
  await prisma.$executeRaw`
    INSERT INTO user_email_addresses (id, user_id, email, verified_at)
    VALUES (${emailId}::uuid, ${userId}::uuid, 'perf-search@naillog.test', now())
  `;
  await prisma.$executeRaw`
    INSERT INTO hospital_memberships (id, user_id, hospital_id, email_address_id)
    VALUES (${membershipId}::uuid, ${userId}::uuid, ${hospitalId}::uuid, ${emailId}::uuid)
  `;
  await prisma.$executeRaw`
    INSERT INTO membership_roles (membership_id, role, granted_by)
    VALUES (${membershipId}::uuid, 'doctor', ${userId}::uuid)
  `;

  await prisma.$executeRaw(Prisma.sql`
    INSERT INTO patients (
      id, hospital_id, patient_hn, first_name, last_name, date_of_birth,
      created_by, created_by_role
    )
    SELECT
      gen_random_uuid(),
      ${hospitalId}::uuid,
      'PERF-' || lpad(patient_number::text, 5, '0'),
      'Patient' || lpad(patient_number::text, 5, '0'),
      'Clinical' || (patient_number % 1000)::text,
      DATE '1980-01-01' + (patient_number % 16000)::integer,
      ${userId}::uuid,
      'doctor'
    FROM generate_series(1, ${PATIENT_COUNT}) AS series(patient_number)
  `);

  await prisma.$executeRaw(Prisma.sql`
    INSERT INTO photo_logs (
      id, hospital_id, patient_id, captured_at, captured_by, captured_by_role
    )
    SELECT
      gen_random_uuid(),
      patient.hospital_id,
      patient.id,
      TIMESTAMPTZ '2023-01-01 00:00:00+00' + ((row_number() OVER (ORDER BY patient.patient_hn) % 1000) * INTERVAL '1 day'),
      ${userId}::uuid,
      'doctor'
    FROM patients patient
    WHERE patient.hospital_id = ${hospitalId}::uuid
  `);

  await prisma.$executeRaw(Prisma.sql`
    INSERT INTO photos (
      id, hospital_id, patient_id, photo_log_id, area, digit, mode,
      taken_at, source, captured_by, captured_by_role, original_file_key,
      file_name
    )
    SELECT
      gen_random_uuid(),
      log.hospital_id,
      log.patient_id,
      log.id,
      CASE WHEN row_number() OVER (ORDER BY log.id) % 2 = 0 THEN 'left_hand' ELSE 'right_hand' END,
      ((row_number() OVER (ORDER BY log.id) % 5) + 1)::smallint,
      CASE WHEN row_number() OVER (ORDER BY log.id) % 2 = 0 THEN 'clinical' ELSE 'dermoscope' END,
      log.captured_at,
      'camera',
      ${userId}::uuid,
      'doctor',
      'perf-search/' || log.id::text || '.jpg',
      'perf-search_' || left(replace(log.id::text, '-', ''), 8) || '.jpg'
    FROM photo_logs log
    WHERE log.hospital_id = ${hospitalId}::uuid
  `);

  await prisma.$executeRaw(Prisma.sql`
    INSERT INTO notes (
      id, hospital_id, photo_log_id, author_id, author_role, current_text
    )
    SELECT
      gen_random_uuid(),
      log.hospital_id,
      log.id,
      ${userId}::uuid,
      'doctor',
      CASE WHEN note_number % 2 = 0
        THEN 'Nail assessment and clinical follow-up for patient ' || patient.patient_hn
        ELSE 'บันทึกการตรวจเล็บและติดตามอาการของผู้ป่วย ' || patient.patient_hn
      END || ' finding ' || note_number::text
    FROM photo_logs log
    JOIN patients patient
      ON patient.hospital_id = log.hospital_id AND patient.id = log.patient_id
    CROSS JOIN generate_series(1, ${NOTES_PER_PATIENT}) AS series(note_number)
    WHERE log.hospital_id = ${hospitalId}::uuid
  `);

  await prisma.$executeRaw`ANALYZE patients`;
  await prisma.$executeRaw`ANALYZE photo_logs`;
  await prisma.$executeRaw`ANALYZE photos`;
  await prisma.$executeRaw`ANALYZE notes`;
  console.log(
    `Loaded ${PATIENT_COUNT} patients, ${PATIENT_COUNT} photo logs, ${PATIENT_COUNT} photos, and ${PATIENT_COUNT * NOTES_PER_PATIENT} notes (no consents)`,
  );
}

async function runSearches(prisma: PrismaClient): Promise<void> {
  const searches: Array<{ name: string; query: Prisma.Sql }> = [
    {
      name: 'patient text and DOB',
      query: Prisma.sql`
        SELECT patient.id
        FROM patients patient
        WHERE patient.hospital_id = (
          SELECT id FROM hospitals WHERE name_en = 'Search performance'
        )
          AND patient.deleted_at IS NULL
          AND (patient.first_name ILIKE '%Patient00042%' OR patient.date_of_birth = DATE '1980-02-12')
        ORDER BY patient.patient_hn
        LIMIT 20
      `,
    },
    {
      name: 'photo log date, position, mode, and capturer',
      query: Prisma.sql`
        SELECT log.id
        FROM photo_logs log
        JOIN patients patient ON patient.hospital_id = log.hospital_id AND patient.id = log.patient_id
        WHERE log.hospital_id = (
          SELECT id FROM hospitals WHERE name_en = 'Search performance'
        )
          AND log.status = 'active'
          AND log.deleted_at IS NULL
          AND (log.captured_at AT TIME ZONE 'Asia/Bangkok')::date BETWEEN DATE '2024-01-01' AND DATE '2025-12-31'
          AND EXISTS (
            SELECT 1 FROM photos photo
            WHERE photo.hospital_id = log.hospital_id
              AND photo.photo_log_id = log.id
              AND photo.area = 'left_hand'
              AND photo.digit = 1
              AND photo.mode = 'clinical'
              AND photo.status = 'active'
              AND photo.deleted_at IS NULL
          )
        ORDER BY log.captured_at DESC
        LIMIT 20
      `,
    },
    {
      name: 'English note text',
      query: Prisma.sql`
        SELECT note.id
        FROM notes note
        JOIN photo_logs log ON log.hospital_id = note.hospital_id AND log.id = note.photo_log_id
        JOIN patients patient ON patient.hospital_id = log.hospital_id AND patient.id = log.patient_id
        WHERE note.hospital_id = (
          SELECT id FROM hospitals WHERE name_en = 'Search performance'
        )
          AND note.status = 'active'
          AND note.deleted_at IS NULL
          AND log.status = 'active'
          AND log.deleted_at IS NULL
          AND patient.status = 'active'
          AND patient.deleted_at IS NULL
          AND note.current_text ILIKE '%nail assessment%'
        ORDER BY note.updated_at DESC
        LIMIT 20
      `,
    },
    {
      name: 'Thai note text',
      query: Prisma.sql`
        SELECT note.id
        FROM notes note
        JOIN photo_logs log ON log.hospital_id = note.hospital_id AND log.id = note.photo_log_id
        WHERE note.hospital_id = (
          SELECT id FROM hospitals WHERE name_en = 'Search performance'
        )
          AND note.status = 'active'
          AND note.deleted_at IS NULL
          AND note.current_text ILIKE '%บันทึกการตรวจเล็บ%'
        ORDER BY note.updated_at DESC
        LIMIT 20
      `,
    },
  ];

  let exceeded = false;
  for (const search of searches) {
    const started = performance.now();
    const rows = await prisma.$queryRaw<unknown[]>(search.query);
    const elapsedMs = performance.now() - started;
    if (!rows.length)
      throw new Error(`${search.name} returned no benchmark matches`);
    console.log(`${search.name}: ${elapsedMs.toFixed(2)} ms`);

    const plan = await prisma.$queryRaw<Array<{ 'QUERY PLAN': string }>>(
      Prisma.sql`EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) ${search.query}`,
    );
    console.log(plan.map((row) => row['QUERY PLAN']).join('\n'));
    if (elapsedMs > MAX_SEARCH_MS) exceeded = true;
  }

  if (exceeded) {
    throw new Error(
      `At least one representative search exceeded ${MAX_SEARCH_MS} ms; inspect the plans and add a focused index migration or revise the query`,
    );
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
