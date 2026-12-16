import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  PatientSearchDto,
  QuickSearchDto,
  SearchDto,
  SearchFiltersDto,
} from './search.dto';

interface SearchToken {
  text: string;
  quoted: boolean;
  phoneDigits: string | null;
}

interface PatientRow {
  id: string;
  patientHn: string;
  firstName: string;
  lastName: string;
  nationality: string | null;
  dateOfBirth: Date | null;
  mobilePhone: string | null;
  email: string | null;
  diagnosis: string | null;
  tags: string | null;
  hidden: boolean;
  rank: number;
  newest: Date;
  matchedName: boolean;
  matchedDate: boolean;
  matchedHn: boolean;
  matchedNationality: boolean;
  matchedPhone: boolean;
  matchedEmail: boolean;
  matchedDiagnosis: boolean;
  matchedTag: boolean;
}

interface LogRow {
  id: string;
  patientId: string;
  patientName: string;
  patientHn: string;
  capturedAt: Date;
  capturerName: string;
  rank: number;
  matchedName: boolean;
  hidden: boolean;
}

interface NoteRow {
  id: string;
  photoId: string | null;
  photoLogId: string;
  patientId: string;
  patientName: string;
  patientHn: string;
  currentText: string;
  authorName: string;
  updatedAt: Date;
  rank: number;
  matchedText: boolean;
  matchedAuthor: boolean;
  hidden: boolean;
}

interface Cursor {
  rank: number;
  newest: string;
  id: string;
  name?: string;
  sort?: 'relevance' | 'date' | 'name';
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async quick(context: AuthContext, query: QuickSearchDto) {
    const options: SearchFiltersDto = {
      q: query.q,
      excludeHidden: query.excludeHidden,
      addedByMe: false,
      sort: 'relevance',
    };
    const [patients, photoLogs, notes] = await Promise.all([
      this.searchPatients(context, options, null, 5),
      this.searchLogs(context, options, null, 5),
      this.searchNotes(context, options, null, 5),
    ]);
    return {
      patients: patients.items,
      photoLogs: photoLogs.items,
      notes: notes.items,
    };
  }

  async search(context: AuthContext, query: SearchDto) {
    if (!context.hospitalId) throw new BadRequestException();
    validateDateRange(query);
    switch (query.type) {
      case 'patients':
        return this.searchPatients(context, query, query.cursor, query.limit);
      case 'logs':
        return this.searchLogs(context, query, query.cursor, query.limit);
      case 'notes':
        return this.searchNotes(context, query, query.cursor, query.limit);
    }
  }

  async searchPatient(
    context: AuthContext,
    patientId: string,
    query: PatientSearchDto,
  ) {
    if (!context.hospitalId) throw new BadRequestException();
    validateDateRange(query);
    const patient = await this.prisma.patient.findFirst({
      where: {
        id: patientId,
        hospitalId: context.hospitalId,
        status: 'active',
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const [photoLogs, notes] = await Promise.all([
      this.searchLogs(context, query, query.cursor, query.limit, patientId),
      this.searchNotes(context, query, query.cursor, query.limit, patientId),
    ]);
    return { photoLogs: photoLogs.items, notes: notes.items };
  }

  private async searchPatients(
    context: AuthContext,
    query: SearchFiltersDto,
    cursor: string | null | undefined,
    limit: number,
  ) {
    const parsed = parseQuery(query.q);
    if (!hasSearchCriteria(query, parsed))
      return { items: [], nextCursor: null };

    const cursorValue = cursor ? decodeCursor(cursor) : null;
    validateCursorSort(cursorValue, query.sort);
    const cursorFilter = patientCursorFilter(cursorValue, query.sort);

    const tokenPredicates = parsed.tokens.map((token) =>
      patientTokenPredicate(token),
    );
    const allTokens = tokenPredicates.length
      ? Prisma.join(tokenPredicates, ' AND ')
      : Prisma.sql`TRUE`;
    const hiddenFilter = query.excludeHidden
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM user_hidden_patients hp
          WHERE hp.user_id = ${context.userId}::uuid
            AND hp.hospital_id = p.hospital_id
            AND hp.patient_id = p.id
        )`
      : Prisma.empty;
    const dateFilter = patientDateFilter(parsed.dates);
    const logFilter = hasLogFilters(query)
      ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM photo_logs pl_filter
          WHERE pl_filter.hospital_id = p.hospital_id
            AND pl_filter.patient_id = p.id
            AND pl_filter.status = 'active'
            AND pl_filter.deleted_at IS NULL
            ${logRangeFilter(query, Prisma.sql`pl_filter.captured_at`)}
            ${photoFilter(query, Prisma.sql`pl_filter`)}
            ${query.capturedBy ? Prisma.sql`AND pl_filter.captured_by = ${query.capturedBy}::uuid` : Prisma.empty}
            ${
              query.noteAuthor
                ? Prisma.sql`AND EXISTS (
              SELECT 1 FROM notes n_filter
              WHERE n_filter.hospital_id = pl_filter.hospital_id
                AND n_filter.photo_log_id = pl_filter.id
                AND n_filter.author_id = ${query.noteAuthor}::uuid
                AND n_filter.status = 'active'
                AND n_filter.deleted_at IS NULL
            )`
                : Prisma.empty
            }
        )`
      : Prisma.empty;
    const patientFilters = patientRecordFilters(
      context,
      query,
      Prisma.sql`p.id`,
      Prisma.sql`p.hospital_id`,
    );

    const normalizedQuery = normalizePhone(
      parsed.tokens.map((token) => token.text).join(''),
    );
    const exactHn = parsed.tokens
      .map((token) => token.text)
      .join('')
      .toLowerCase();

    const rows = await this.prisma.$queryRaw<PatientRow[]>(Prisma.sql`
      WITH patient_matches AS (
        SELECT
          p.id,
          p.patient_hn AS "patientHn",
          p.first_name AS "firstName",
          p.last_name AS "lastName",
          p.nationality,
          p.date_of_birth AS "dateOfBirth",
          p.mobile_phone AS "mobilePhone",
          p.email::text AS email,
          COALESCE(latest_version.diagnosis_label, dh.diagnosis_label) AS diagnosis,
          COALESCE(tag_names.names, '') AS tags,
          EXISTS (
            SELECT 1 FROM user_hidden_patients hp
            WHERE hp.user_id = ${context.userId}::uuid
              AND hp.hospital_id = p.hospital_id
              AND hp.patient_id = p.id
          ) AS hidden,
          CASE
            WHEN ${Boolean(exactHn)} AND lower(p.patient_hn) = ${exactHn} THEN 0
            WHEN ${Boolean(exactHn)} AND lower(p.patient_hn) LIKE ${prefixLikePattern(exactHn)} ESCAPE '\\'
              THEN 1
            ELSE 2
          END AS rank,
          p.created_at AS newest,
          ${textMatch(Prisma.sql`(p.first_name || ' ' || p.last_name)`, parsed.fullText)} AS "matchedName",
          ${textMatch(Prisma.sql`p.date_of_birth::text`, parsed.fullText)} AS "matchedDate",
          ${textMatch(Prisma.sql`p.patient_hn`, parsed.fullText)} AS "matchedHn",
          ${textMatch(Prisma.sql`p.nationality::text`, parsed.fullText)} AS "matchedNationality",
          (${
            normalizedQuery
              ? Prisma.sql`position(${normalizedQuery} in (${phoneNormalizedSql(Prisma.sql`p.mobile_phone`)}) ) > 0`
              : Prisma.sql`FALSE`
          } ) AS "matchedPhone",
          ${textMatch(Prisma.sql`COALESCE(p.email::text, '')`, parsed.fullText)} AS "matchedEmail",
          ${textMatch(Prisma.sql`COALESCE(latest_version.diagnosis_label, dh.diagnosis_label, '')`, parsed.fullText)} AS "matchedDiagnosis",
          ${textMatch(Prisma.sql`COALESCE(tag_names.names, '')`, parsed.fullText)} AS "matchedTag"
        FROM patients p
        LEFT JOIN LATERAL (
          SELECT pdh.id, pdh.hospital_id, pdh.diagnosis_label
          FROM patient_diagnosis_history pdh
          WHERE pdh.hospital_id = p.hospital_id
            AND pdh.patient_id = p.id
            AND pdh.ended_at IS NULL
          ORDER BY pdh.created_at DESC
          LIMIT 1
        ) dh ON TRUE
        LEFT JOIN LATERAL (
          SELECT pdhv.diagnosis_label
          FROM patient_diagnosis_history_versions pdhv
          WHERE pdhv.hospital_id = dh.hospital_id
            AND pdhv.diagnosis_record_id = dh.id
          ORDER BY pdhv.version DESC
          LIMIT 1
        ) latest_version ON TRUE
        LEFT JOIN LATERAL (
          SELECT string_agg(ut.tag_name, ' ' ORDER BY ut.tag_name) AS names
          FROM user_tag_assignments uta
          JOIN user_tags ut
            ON ut.id = uta.tag_id
           AND ut.user_id = uta.user_id
           AND ut.hospital_id = uta.hospital_id
          WHERE uta.user_id = ${context.userId}::uuid
            AND uta.hospital_id = p.hospital_id
            AND uta.patient_id = p.id
        ) tag_names ON TRUE
        WHERE p.hospital_id = ${context.hospitalId}::uuid
          AND p.status = 'active'
          AND p.deleted_at IS NULL
          ${hiddenFilter}
          ${patientFilters}
          ${logFilter}
          AND (${allTokens})
          ${dateFilter}
      )
      SELECT * FROM patient_matches pm
      WHERE TRUE
      ${cursorFilter}
      ${patientOrderBy(query.sort)}
      LIMIT ${limit + 1}
    `);

    const hasMore = rows.length > limit;
    const visibleRows = query.excludeHidden
      ? rows.filter((row) => !row.hidden)
      : rows;
    const items = visibleRows.slice(0, limit).map((row) => {
      const name = `${row.firstName} ${row.lastName}`;
      const matchedFields = matchedPatientFields(row);
      const excerptSource = matchedFields.includes('hn')
        ? row.patientHn
        : matchedFields.includes('name')
          ? name
          : row.patientHn;
      return {
        type: 'patient',
        patient: { id: row.id, name, hn: row.patientHn },
        matchedFields,
        patientId: row.id,
        logId: null,
        noteId: null,
        hidden: row.hidden,
        excerpt: makeSegments(excerptSource, parsed),
      };
    });

    const last = rows[limit - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({
            rank: last.rank,
            newest: last.newest.toISOString(),
            id: last.id,
            name: `${last.firstName} ${last.lastName}`.toLowerCase(),
            sort: query.sort,
          })
        : null;
    return { items, nextCursor };
  }

  private async searchLogs(
    context: AuthContext,
    query: SearchFiltersDto,
    cursor: string | null | undefined,
    limit: number,
    patientScope?: string,
  ) {
    const parsed = parseQuery(query.q);
    if (!hasSearchCriteria(query, parsed, patientScope))
      return { items: [], nextCursor: null };
    const cursorValue = cursor ? decodeCursor(cursor) : null;
    validateCursorSort(cursorValue, query.sort);
    const cursorFilter = logCursorFilter(
      cursorValue,
      query.sort,
      logRankExpression(parsed),
    );
    const hiddenFilter = query.excludeHidden
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM user_hidden_patients hp
          WHERE hp.user_id = ${context.userId}::uuid
            AND hp.hospital_id = pl.hospital_id
            AND hp.patient_id = pl.patient_id
        )`
      : Prisma.empty;
    const tokenPredicates = parsed.tokens.map((token) =>
      logTokenPredicate(token),
    );
    const allTokens = tokenPredicates.length
      ? Prisma.join(tokenPredicates, ' AND ')
      : Prisma.sql`TRUE`;
    const relatedPatientFilters = patientRecordFilters(
      context,
      query,
      Prisma.sql`p.id`,
      Prisma.sql`p.hospital_id`,
    );

    const rows = await this.prisma.$queryRaw<LogRow[]>(Prisma.sql`
      SELECT
        pl.id,
        pl.patient_id AS "patientId",
        (p.first_name || ' ' || p.last_name) AS "patientName",
        p.patient_hn AS "patientHn",
        pl.captured_at AS "capturedAt",
        (u.first_name || ' ' || u.last_name) AS "capturerName",
        ${logRankExpression(parsed)} AS rank,
        ${textMatch(Prisma.sql`(u.first_name || ' ' || u.last_name)`, parsed.fullText)} AS "matchedName",
        EXISTS (
          SELECT 1 FROM user_hidden_patients hp
          WHERE hp.user_id = ${context.userId}::uuid
            AND hp.hospital_id = pl.hospital_id
            AND hp.patient_id = pl.patient_id
        ) AS hidden
      FROM photo_logs pl
      JOIN patients p
        ON p.hospital_id = pl.hospital_id AND p.id = pl.patient_id
      JOIN users u ON u.id = pl.captured_by
      WHERE pl.hospital_id = ${context.hospitalId}::uuid
        AND pl.status = 'active'
        AND pl.deleted_at IS NULL
        AND p.status = 'active'
        AND p.deleted_at IS NULL
        ${hiddenFilter}
        ${patientScope ? Prisma.sql`AND p.id = ${patientScope}::uuid` : Prisma.empty}
        ${logRangeFilter(query, Prisma.sql`pl.captured_at`)}
        ${photoFilter(query, Prisma.sql`pl`)}
        ${query.capturedBy ? Prisma.sql`AND pl.captured_by = ${query.capturedBy}::uuid` : Prisma.empty}
        ${
          query.noteAuthor
            ? Prisma.sql`AND EXISTS (
          SELECT 1 FROM notes n_filter
          WHERE n_filter.hospital_id = pl.hospital_id
            AND n_filter.photo_log_id = pl.id
            AND n_filter.author_id = ${query.noteAuthor}::uuid
            AND n_filter.status = 'active'
            AND n_filter.deleted_at IS NULL
        )`
            : Prisma.empty
        }
        ${relatedPatientFilters}
        ${dateSearchFilter(parsed.dates, Prisma.sql`pl.captured_at`, Prisma.sql`p.date_of_birth`)}
        AND (${allTokens})
        ${cursorFilter}
      ${logOrderBy(query.sort)}
      LIMIT ${limit + 1}
    `);

    const hasMore = rows.length > limit;
    const visibleRows = query.excludeHidden
      ? rows.filter((row) => !row.hidden)
      : rows;
    const items = visibleRows.slice(0, limit).map((row) => ({
      type: 'log',
      patient: { id: row.patientId, name: row.patientName, hn: row.patientHn },
      matchedFields: row.matchedName ? ['capturer'] : ['capturer'],
      patientId: row.patientId,
      logId: row.id,
      noteId: null,
      hidden: row.hidden,
      excerpt: makeSegments(row.capturerName, parsed),
    }));
    const last = rows[limit - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({
            rank: last.rank,
            newest: last.capturedAt.toISOString(),
            id: last.id,
            name: last.patientName.toLowerCase(),
            sort: query.sort,
          })
        : null;
    return { items, nextCursor };
  }

  private async searchNotes(
    context: AuthContext,
    query: SearchFiltersDto,
    cursor: string | null | undefined,
    limit: number,
    patientScope?: string,
  ) {
    const parsed = parseQuery(query.q);
    if (!hasSearchCriteria(query, parsed, patientScope))
      return { items: [], nextCursor: null };
    const cursorValue = cursor ? decodeCursor(cursor) : null;
    validateCursorSort(cursorValue, query.sort);
    const cursorFilter = noteCursorFilter(
      cursorValue,
      query.sort,
      noteRankExpression(parsed),
    );
    const hiddenFilter = query.excludeHidden
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM user_hidden_patients hp
          WHERE hp.user_id = ${context.userId}::uuid
            AND hp.hospital_id = n.hospital_id
            AND hp.patient_id = pl.patient_id
        )`
      : Prisma.empty;
    const tokenPredicates = parsed.tokens.map((token) =>
      noteTokenPredicate(token),
    );
    const allTokens = tokenPredicates.length
      ? Prisma.join(tokenPredicates, ' AND ')
      : Prisma.sql`TRUE`;
    const relatedPatientFilters = patientRecordFilters(
      context,
      query,
      Prisma.sql`p.id`,
      Prisma.sql`p.hospital_id`,
    );

    const rows = await this.prisma.$queryRaw<NoteRow[]>(Prisma.sql`
      SELECT
        n.id,
        n.photo_id AS "photoId",
        n.photo_log_id AS "photoLogId",
        pl.patient_id AS "patientId",
        (p.first_name || ' ' || p.last_name) AS "patientName",
        p.patient_hn AS "patientHn",
        n.current_text AS "currentText",
        (u.first_name || ' ' || u.last_name) AS "authorName",
        n.updated_at AS "updatedAt",
        ${noteRankExpression(parsed)} AS rank,
        ${textMatch(Prisma.sql`n.current_text`, parsed.fullText)} AS "matchedText",
        ${textMatch(Prisma.sql`(u.first_name || ' ' || u.last_name)`, parsed.fullText)} AS "matchedAuthor",
        EXISTS (
          SELECT 1 FROM user_hidden_patients hp
          WHERE hp.user_id = ${context.userId}::uuid
            AND hp.hospital_id = n.hospital_id
            AND hp.patient_id = pl.patient_id
        ) AS hidden
      FROM notes n
      JOIN photo_logs pl
        ON pl.hospital_id = n.hospital_id AND pl.id = n.photo_log_id
      JOIN patients p
        ON p.hospital_id = n.hospital_id AND p.id = pl.patient_id
      JOIN users u ON u.id = n.author_id
      WHERE n.hospital_id = ${context.hospitalId}::uuid
        AND n.status = 'active'
        AND n.deleted_at IS NULL
        AND pl.status = 'active'
        AND pl.deleted_at IS NULL
        AND p.status = 'active'
        AND p.deleted_at IS NULL
        ${hiddenFilter}
        ${patientScope ? Prisma.sql`AND p.id = ${patientScope}::uuid` : Prisma.empty}
        ${logRangeFilter(query, Prisma.sql`pl.captured_at`)}
        ${photoFilter(query, Prisma.sql`pl`)}
        ${query.capturedBy ? Prisma.sql`AND pl.captured_by = ${query.capturedBy}::uuid` : Prisma.empty}
        ${query.noteAuthor ? Prisma.sql`AND n.author_id = ${query.noteAuthor}::uuid` : Prisma.empty}
        ${relatedPatientFilters}
        ${dateSearchFilter(parsed.dates, Prisma.sql`pl.captured_at`, Prisma.sql`p.date_of_birth`)}
        AND (${allTokens})
        ${cursorFilter}
      ${noteOrderBy(query.sort)}
      LIMIT ${limit + 1}
    `);

    const hasMore = rows.length > limit;
    const visibleRows = query.excludeHidden
      ? rows.filter((row) => !row.hidden)
      : rows;
    const items = visibleRows.slice(0, limit).map((row) => ({
      type: 'note',
      patient: { id: row.patientId, name: row.patientName, hn: row.patientHn },
      matchedFields: [
        ...(row.matchedText ? ['text'] : []),
        ...(row.matchedAuthor ? ['author'] : []),
      ],
      patientId: row.patientId,
      logId: row.photoLogId,
      noteId: row.id,
      hidden: row.hidden,
      excerpt: makeSegments(row.currentText, parsed),
    }));
    const last = rows[limit - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({
            rank: last.rank,
            newest: last.updatedAt.toISOString(),
            id: last.id,
            name: last.patientName.toLowerCase(),
            sort: query.sort,
          })
        : null;
    return { items, nextCursor };
  }
}

function parseQuery(raw: string): {
  tokens: SearchToken[];
  fullText: string;
  dates: string[];
} {
  const rawQuery = raw.trim();
  if (!rawQuery) return { tokens: [], fullText: '', dates: [] };
  const dates: string[] = [];
  const query = rawQuery.replace(
    /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})\b/g,
    (value) => {
      const parsed = parseDateInput(value);
      if (parsed) dates.push(parsed);
      return ' ';
    },
  );
  const phoneLike = /^[+()\d\s-]+$/.test(query) && /\d/.test(query);
  if (phoneLike) {
    return {
      tokens: [makeToken(query, false)],
      fullText: query.toLowerCase(),
      dates,
    };
  }
  const tokens: SearchToken[] = [];
  let index = 0;
  while (index < query.length) {
    if (/\s/.test(query[index])) {
      index += 1;
      continue;
    }
    if (query[index] === '"') {
      const end = query.indexOf('"', index + 1);
      if (end === -1) {
        const text = query.slice(index + 1).trim();
        if (text) tokens.push(makeToken(text, true));
        break;
      }
      const text = query.slice(index + 1, end).trim();
      if (text) tokens.push(makeToken(text, true));
      index = end + 1;
      continue;
    }
    let end = index;
    while (end < query.length && !/\s/.test(query[end])) end += 1;
    const text = query.slice(index, end).trim();
    if (text) tokens.push(makeToken(text, false));
    index = end;
  }

  if (!tokens.length) {
    const phoneDigits = normalizePhone(query);
    if (phoneDigits) tokens.push(makeToken(query, false));
  }
  return { tokens, fullText: query.trim().toLowerCase(), dates };
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function parseDateInput(value: string): string | null {
  let year: number;
  let month: number;
  let day: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value.trim());
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
    if (match) {
      day = Number(match[1]);
      month = Number(match[2]);
      year = Number(match[3]);
    } else {
      match = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(value.trim());
      if (!match) return null;
      day = Number(match[1]);
      month = MONTHS[match[2].toLowerCase()];
      year = Number(match[3]);
    }
  }
  if (year >= 2400) year -= 543;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  )
    return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function validateDateRange(query: SearchFiltersDto): void {
  const from = query.from ? parseDateInput(query.from) : null;
  const to = query.to ? parseDateInput(query.to) : null;
  if ((query.from && !from) || (query.to && !to))
    throw new BadRequestException('Invalid date filter');
  if (from && to && from > to)
    throw new BadRequestException('from must be on or before to');
  if (from) query.from = from;
  if (to) query.to = to;
}

function dateListPredicate(
  dates: string[],
  expression: Prisma.Sql,
): Prisma.Sql {
  if (!dates.length) return Prisma.sql`FALSE`;
  return Prisma.join(
    dates.map((date) => Prisma.sql`(${expression} = ${date}::date)`),
    ' OR ',
  );
}

function patientDateFilter(dates: string[]): Prisma.Sql {
  if (!dates.length) return Prisma.empty;
  return Prisma.sql`AND (
    ${dateListPredicate(dates, Prisma.sql`p.date_of_birth`)}
    OR EXISTS (
      SELECT 1 FROM photo_logs pl_date
      WHERE pl_date.hospital_id = p.hospital_id
        AND pl_date.patient_id = p.id
        AND pl_date.status = 'active'
        AND pl_date.deleted_at IS NULL
        AND (${dateListPredicate(dates, Prisma.sql`(pl_date.captured_at AT TIME ZONE 'Asia/Bangkok')::date`)})
    )
  )`;
}

function dateSearchFilter(
  dates: string[],
  capturedAt: Prisma.Sql,
  dateOfBirth: Prisma.Sql,
): Prisma.Sql {
  if (!dates.length) return Prisma.empty;
  return Prisma.sql`AND (
    ${dateListPredicate(dates, Prisma.sql`(${capturedAt} AT TIME ZONE 'Asia/Bangkok')::date`)}
    OR ${dateListPredicate(dates, dateOfBirth)}
  )`;
}

function logRangeFilter(
  query: SearchFiltersDto,
  capturedAt: Prisma.Sql,
): Prisma.Sql {
  const from = query.from
    ? Prisma.sql`AND (${capturedAt} AT TIME ZONE 'Asia/Bangkok')::date >= ${query.from}::date`
    : Prisma.empty;
  const to = query.to
    ? Prisma.sql`AND (${capturedAt} AT TIME ZONE 'Asia/Bangkok')::date <= ${query.to}::date`
    : Prisma.empty;
  return Prisma.sql`${from} ${to}`;
}

function hasLogFilters(query: SearchFiltersDto): boolean {
  return Boolean(
    query.from ||
    query.to ||
    query.area ||
    query.digit ||
    query.mode ||
    query.capturedBy ||
    query.noteAuthor,
  );
}

function photoFilter(
  query: SearchFiltersDto,
  photoLog: Prisma.Sql,
): Prisma.Sql {
  if (!query.area && query.digit === undefined && !query.mode)
    return Prisma.empty;
  return Prisma.sql`AND EXISTS (
    SELECT 1 FROM photos filter_photo
    WHERE filter_photo.hospital_id = ${photoLog}.hospital_id
      AND filter_photo.photo_log_id = ${photoLog}.id
      AND filter_photo.status = 'active'
      AND filter_photo.deleted_at IS NULL
      ${query.area ? Prisma.sql`AND filter_photo.area = ${query.area}` : Prisma.empty}
      ${query.digit !== undefined ? Prisma.sql`AND filter_photo.digit = ${query.digit}` : Prisma.empty}
      ${query.mode ? Prisma.sql`AND filter_photo.mode = ${query.mode}` : Prisma.empty}
  )`;
}

function patientRecordFilters(
  context: AuthContext,
  query: SearchFiltersDto,
  patientId: Prisma.Sql,
  hospitalId: Prisma.Sql,
): Prisma.Sql {
  const addedByMe = query.addedByMe
    ? Prisma.sql`AND p.created_by = ${context.userId}::uuid`
    : Prisma.empty;
  const tags = query.tagIds?.length
    ? Prisma.sql`AND EXISTS (
        SELECT 1 FROM user_tag_assignments search_tags
        WHERE search_tags.user_id = ${context.userId}::uuid
          AND search_tags.hospital_id = ${hospitalId}
          AND search_tags.patient_id = ${patientId}
          AND search_tags.tag_id IN (${Prisma.join(query.tagIds.map((id) => Prisma.sql`${id}::uuid`))})
      )`
    : Prisma.empty;
  const consent = consentStatusFilter(
    query.consentStatus,
    patientId,
    hospitalId,
  );
  return Prisma.sql`${addedByMe} ${tags} ${consent}`;
}

function consentStatusFilter(
  status: SearchFiltersDto['consentStatus'],
  patientId: Prisma.Sql,
  hospitalId: Prisma.Sql,
): Prisma.Sql {
  if (!status) return Prisma.empty;
  return Prisma.sql`AND COALESCE((
    SELECT consent.status
    FROM patient_consents consent
    WHERE consent.hospital_id = ${hospitalId}
      AND consent.patient_id = ${patientId}
    ORDER BY consent.consented_at DESC, consent.id DESC
    LIMIT 1
  ), 'pending') = ${status}`;
}

function hasSearchCriteria(
  query: SearchFiltersDto,
  parsed: ReturnType<typeof parseQuery>,
  patientScope?: string,
): boolean {
  return Boolean(
    parsed.tokens.length ||
    parsed.dates.length ||
    query.excludeHidden ||
    query.from ||
    query.to ||
    query.area ||
    query.digit !== undefined ||
    query.mode ||
    query.capturedBy ||
    query.noteAuthor ||
    query.tagIds?.length ||
    query.addedByMe ||
    query.consentStatus ||
    patientScope,
  );
}

function validateCursorSort(
  cursor: Cursor | null,
  sort: SearchFiltersDto['sort'],
): void {
  if (cursor?.sort && cursor.sort !== sort)
    throw new BadRequestException('Cursor sort does not match sort');
  if (sort === 'name' && cursor && !cursor.name)
    throw new BadRequestException('Invalid cursor');
}

function patientOrderBy(sort: SearchFiltersDto['sort']): Prisma.Sql {
  if (sort === 'name')
    return Prisma.sql`ORDER BY lower(pm."firstName" || ' ' || pm."lastName") ASC, pm.id ASC`;
  if (sort === 'date') return Prisma.sql`ORDER BY pm.newest DESC, pm.id DESC`;
  return Prisma.sql`ORDER BY pm.rank ASC, pm.newest DESC, pm.id DESC`;
}

function patientCursorFilter(
  cursor: Cursor | null,
  sort: SearchFiltersDto['sort'],
): Prisma.Sql {
  if (!cursor) return Prisma.empty;
  if (sort === 'name')
    return Prisma.sql`AND (
      lower(pm."firstName" || ' ' || pm."lastName") > ${cursor.name}
      OR (lower(pm."firstName" || ' ' || pm."lastName") = ${cursor.name} AND pm.id > ${cursor.id}::uuid)
    )`;
  if (sort === 'date')
    return Prisma.sql`AND (pm.newest < ${cursor.newest}::timestamptz
      OR (pm.newest = ${cursor.newest}::timestamptz AND pm.id < ${cursor.id}::uuid))`;
  return Prisma.sql`AND (
    pm.rank > ${cursor.rank}
    OR (pm.rank = ${cursor.rank}
      AND (pm.newest < ${cursor.newest}::timestamptz
        OR (pm.newest = ${cursor.newest}::timestamptz AND pm.id < ${cursor.id}::uuid)))
  )`;
}

function logOrderBy(sort: SearchFiltersDto['sort']): Prisma.Sql {
  if (sort === 'name')
    return Prisma.sql`ORDER BY lower(p.first_name || ' ' || p.last_name) ASC, pl.id ASC`;
  if (sort === 'date')
    return Prisma.sql`ORDER BY pl.captured_at DESC, pl.id DESC`;
  return Prisma.sql`ORDER BY rank ASC, pl.captured_at DESC, pl.id DESC`;
}

function logRankExpression(parsed: ReturnType<typeof parseQuery>): Prisma.Sql {
  return Prisma.sql`CASE
    WHEN ${Boolean(parsed.fullText)} AND lower(p.patient_hn) = ${parsed.fullText.trim()} THEN 0
    WHEN ${Boolean(parsed.fullText)} AND lower(p.first_name || ' ' || p.last_name) = ${parsed.fullText.trim()} THEN 1
    ELSE 2
  END`;
}

function logCursorFilter(
  cursor: Cursor | null,
  sort: SearchFiltersDto['sort'],
  rank: Prisma.Sql,
): Prisma.Sql {
  if (!cursor) return Prisma.empty;
  if (sort === 'name')
    return Prisma.sql`AND (
      lower(p.first_name || ' ' || p.last_name) > ${cursor.name}
      OR (lower(p.first_name || ' ' || p.last_name) = ${cursor.name} AND pl.id > ${cursor.id}::uuid)
    )`;
  if (sort === 'relevance')
    return Prisma.sql`AND (
      (${rank}) > ${cursor.rank}
      OR ((${rank}) = ${cursor.rank} AND (pl.captured_at < ${cursor.newest}::timestamptz
        OR (pl.captured_at = ${cursor.newest}::timestamptz AND pl.id < ${cursor.id}::uuid)))
    )`;
  return Prisma.sql`AND (pl.captured_at < ${cursor.newest}::timestamptz
    OR (pl.captured_at = ${cursor.newest}::timestamptz AND pl.id < ${cursor.id}::uuid))`;
}

function noteOrderBy(sort: SearchFiltersDto['sort']): Prisma.Sql {
  if (sort === 'name')
    return Prisma.sql`ORDER BY lower(p.first_name || ' ' || p.last_name) ASC, n.id ASC`;
  if (sort === 'date') return Prisma.sql`ORDER BY n.updated_at DESC, n.id DESC`;
  return Prisma.sql`ORDER BY rank ASC, n.updated_at DESC, n.id DESC`;
}

function noteRankExpression(parsed: ReturnType<typeof parseQuery>): Prisma.Sql {
  return Prisma.sql`CASE
    WHEN ${Boolean(parsed.fullText)} AND lower(p.patient_hn) = ${parsed.fullText.trim()} THEN 0
    WHEN ${Boolean(parsed.fullText)} AND lower(p.first_name || ' ' || p.last_name) = ${parsed.fullText.trim()} THEN 1
    WHEN ${Boolean(parsed.fullText)} AND lower(n.current_text) = ${parsed.fullText.trim()} THEN 2
    ELSE 3
  END`;
}

function noteCursorFilter(
  cursor: Cursor | null,
  sort: SearchFiltersDto['sort'],
  rank: Prisma.Sql,
): Prisma.Sql {
  if (!cursor) return Prisma.empty;
  if (sort === 'name')
    return Prisma.sql`AND (
      lower(p.first_name || ' ' || p.last_name) > ${cursor.name}
      OR (lower(p.first_name || ' ' || p.last_name) = ${cursor.name} AND n.id > ${cursor.id}::uuid)
    )`;
  if (sort === 'relevance')
    return Prisma.sql`AND (
      (${rank}) > ${cursor.rank}
      OR ((${rank}) = ${cursor.rank} AND (n.updated_at < ${cursor.newest}::timestamptz
        OR (n.updated_at = ${cursor.newest}::timestamptz AND n.id < ${cursor.id}::uuid)))
    )`;
  return Prisma.sql`AND (n.updated_at < ${cursor.newest}::timestamptz
    OR (n.updated_at = ${cursor.newest}::timestamptz AND n.id < ${cursor.id}::uuid))`;
}

function makeToken(text: string, quoted: boolean): SearchToken {
  const phoneDigits = normalizePhone(text);
  const phoneLike = /^[+()\d\s-]+$/.test(text) && /\d/.test(text);
  return { text, quoted, phoneDigits: phoneLike ? phoneDigits : null };
}

function normalizePhone(value: string): string {
  const digits = value.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('66')) return digits.slice(2);
  if (digits.startsWith('0')) return digits.replace(/^0+/, '');
  return digits;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function likePattern(value: string): string {
  return `%${escapeLike(value)}%`;
}

function prefixLikePattern(value: string): string {
  return `${escapeLike(value.toLowerCase())}%`;
}

function phoneNormalizedSql(column: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`CASE
    WHEN regexp_replace(${column}, '[^0-9]', '', 'g') LIKE '66%' THEN substr(regexp_replace(${column}, '[^0-9]', '', 'g'), 3)
    WHEN regexp_replace(${column}, '[^0-9]', '', 'g') LIKE '0%' THEN ltrim(regexp_replace(${column}, '[^0-9]', '', 'g'), '0')
    ELSE regexp_replace(${column}, '[^0-9]', '', 'g')
  END`;
}

function phonePredicate(token: SearchToken, column: Prisma.Sql): Prisma.Sql {
  if (!token.phoneDigits) return Prisma.empty;
  const normalized = phoneNormalizedSql(column);
  return Prisma.sql`position(${token.phoneDigits} in (${normalized})) > 0`;
}

function textPredicate(token: SearchToken, columns: Prisma.Sql[]): Prisma.Sql {
  const pattern = likePattern(token.text.toLowerCase());
  const compactPattern = likePattern(
    token.text.replace(/\s+/g, '').toLowerCase(),
  );
  return Prisma.join(
    columns.map(
      (column) => Prisma.sql`(
    lower(${column}::text) ILIKE ${pattern} ESCAPE '\\'
    OR regexp_replace(lower(${column}::text), '\\s+', '', 'g') ILIKE ${compactPattern} ESCAPE '\\'
  )`,
    ),
    ' OR ',
  );
}

function textMatch(column: Prisma.Sql, value: string): Prisma.Sql {
  if (!value) return Prisma.sql`FALSE`;
  return Prisma.sql`(${column} ILIKE ${likePattern(value)} ESCAPE '\\')`;
}

function patientTokenPredicate(token: SearchToken): Prisma.Sql {
  if (token.phoneDigits) {
    return Prisma.sql`(${phonePredicate(token, Prisma.sql`p.mobile_phone`)})`;
  }
  return Prisma.sql`(
    ${textPredicate(token, [Prisma.sql`p.patient_hn`, Prisma.sql`p.first_name`, Prisma.sql`p.last_name`, Prisma.sql`(p.first_name || ' ' || p.last_name)`, Prisma.sql`p.date_of_birth::text`, Prisma.sql`p.nationality::text`, Prisma.sql`p.email::text`, Prisma.sql`COALESCE(latest_version.diagnosis_label, dh.diagnosis_label, '')`, Prisma.sql`COALESCE(tag_names.names, '')`])}
  )`;
}

function logTokenPredicate(token: SearchToken): Prisma.Sql {
  return Prisma.sql`(
    ${textPredicate(token, [Prisma.sql`u.first_name`, Prisma.sql`u.last_name`, Prisma.sql`(u.first_name || ' ' || u.last_name)`, Prisma.sql`p.first_name`, Prisma.sql`p.last_name`, Prisma.sql`p.patient_hn`, Prisma.sql`p.date_of_birth::text`])}
    OR EXISTS (
      SELECT 1 FROM photos search_photo
      WHERE search_photo.hospital_id = pl.hospital_id
        AND search_photo.photo_log_id = pl.id
        AND search_photo.status = 'active'
        AND search_photo.deleted_at IS NULL
        AND (${textPredicate(token, [Prisma.sql`search_photo.area`, Prisma.sql`search_photo.digit::text`, Prisma.sql`search_photo.mode`])})
    )
  )`;
}

function noteTokenPredicate(token: SearchToken): Prisma.Sql {
  return Prisma.sql`(
    ${textPredicate(token, [Prisma.sql`n.current_text`, Prisma.sql`u.first_name`, Prisma.sql`u.last_name`, Prisma.sql`(u.first_name || ' ' || u.last_name)`, Prisma.sql`p.first_name`, Prisma.sql`p.last_name`, Prisma.sql`p.patient_hn`, Prisma.sql`p.date_of_birth::text`])}
    OR EXISTS (
      SELECT 1 FROM photos search_photo
      WHERE search_photo.hospital_id = pl.hospital_id
        AND search_photo.photo_log_id = pl.id
        AND search_photo.status = 'active'
        AND search_photo.deleted_at IS NULL
        AND (${textPredicate(token, [Prisma.sql`search_photo.area`, Prisma.sql`search_photo.digit::text`, Prisma.sql`search_photo.mode`])})
    )
  )`;
}

function matchedPatientFields(row: PatientRow): string[] {
  const fields: string[] = [];
  if (row.matchedHn) fields.push('hn');
  if (row.matchedName) fields.push('name');
  if (row.matchedDate) fields.push('dateOfBirth');
  if (row.matchedNationality) fields.push('nationality');
  if (row.matchedPhone) fields.push('phone');
  if (row.matchedEmail) fields.push('email');
  if (row.matchedDiagnosis) fields.push('diagnosis');
  if (row.matchedTag) fields.push('tag');
  return fields;
}

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function decodeCursor(cursor: string): Cursor {
  try {
    const value = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as Partial<Cursor>;
    if (
      typeof value.rank !== 'number' ||
      typeof value.newest !== 'string' ||
      typeof value.id !== 'string' ||
      Number.isNaN(value.rank) ||
      (value.sort !== undefined &&
        !['relevance', 'date', 'name'].includes(value.sort))
    )
      throw new Error();
    return value as Cursor;
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}

function makeSegments(
  text: string,
  parsed: { tokens: SearchToken[] },
): Array<{ text: string; match: boolean }> {
  const lower = text.toLowerCase();
  const matches = parsed.tokens
    .map((token) =>
      token.phoneDigits ? -1 : lower.indexOf(token.text.toLowerCase()),
    )
    .filter((index) => index >= 0);
  const first = matches.length ? Math.min(...matches) : 0;
  const start = Math.max(0, first - 60);
  const end = Math.min(text.length, start + 160);
  const slice = text.slice(start, end);
  const sliceLower = slice.toLowerCase();
  const ranges: Array<{ start: number; end: number }> = [];
  for (const token of parsed.tokens) {
    if (token.phoneDigits) continue;
    let from = 0;
    const needle = token.text.toLowerCase();
    while (from < slice.length) {
      const found = sliceLower.indexOf(needle, from);
      if (found < 0) break;
      ranges.push({ start: found, end: found + needle.length });
      from = found + needle.length;
    }
  }
  ranges.sort((a, b) => a.start - b.start);
  const segments: Array<{ text: string; match: boolean }> = [];
  let index = 0;
  for (const range of ranges) {
    if (range.start > index)
      segments.push({ text: slice.slice(index, range.start), match: false });
    if (range.end > index) {
      segments.push({
        text: slice.slice(Math.max(index, range.start), range.end),
        match: true,
      });
      index = range.end;
    }
  }
  if (index < slice.length)
    segments.push({ text: slice.slice(index), match: false });
  return segments.length ? segments : [{ text: slice, match: false }];
}
