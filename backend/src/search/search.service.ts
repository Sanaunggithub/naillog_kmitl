import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { QuickSearchDto, SearchDto } from './search.dto';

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
  mobilePhone: string | null;
  email: string | null;
  diagnosis: string | null;
  tags: string | null;
  hidden: boolean;
  rank: number;
  newest: Date;
  matchedName: boolean;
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
  matchedText: boolean;
  matchedAuthor: boolean;
  hidden: boolean;
}

interface Cursor {
  rank: number;
  newest: string;
  id: string;
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async quick(context: AuthContext, query: QuickSearchDto) {
    const [patients, photoLogs, notes] = await Promise.all([
      this.searchPatients(context, query.q, query.excludeHidden, null, 5),
      this.searchLogs(context, query.q, query.excludeHidden, null, 5),
      this.searchNotes(context, query.q, query.excludeHidden, null, 5),
    ]);
    return {
      patients: patients.items,
      photoLogs: photoLogs.items,
      notes: notes.items,
    };
  }

  async search(context: AuthContext, query: SearchDto) {
    if (!context.hospitalId) throw new BadRequestException();
    switch (query.type) {
      case 'patients':
        return this.searchPatients(
          context,
          query.q,
          query.excludeHidden,
          query.cursor,
          query.limit,
        );
      case 'logs':
        return this.searchLogs(
          context,
          query.q,
          query.excludeHidden,
          query.cursor,
          query.limit,
        );
      case 'notes':
        return this.searchNotes(
          context,
          query.q,
          query.excludeHidden,
          query.cursor,
          query.limit,
        );
    }
  }

  private async searchPatients(
    context: AuthContext,
    rawQuery: string,
    excludeHidden: boolean,
    cursor: string | null | undefined,
    limit: number,
  ) {
    const parsed = parseQuery(rawQuery);
    if (!parsed.tokens.length) return { items: [], nextCursor: null };

    const cursorValue = cursor ? decodeCursor(cursor) : null;
    const cursorFilter = cursorValue
      ? Prisma.sql`AND (
          pm.rank > ${cursorValue.rank}
          OR (pm.rank = ${cursorValue.rank}
            AND (pm.newest < ${cursorValue.newest}::timestamptz
              OR (pm.newest = ${cursorValue.newest}::timestamptz AND pm.id < ${cursorValue.id}::uuid)))
        )`
      : Prisma.empty;

    const tokenPredicates = parsed.tokens.map((token) =>
      patientTokenPredicate(token),
    );
    const allTokens = Prisma.join(tokenPredicates, ' AND ');
    const hiddenFilter = excludeHidden
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM user_hidden_patients hp
          WHERE hp.user_id = ${context.userId}::uuid
            AND hp.hospital_id = p.hospital_id
            AND hp.patient_id = p.id
        )`
      : Prisma.empty;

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
          p.mobile_phone AS "mobilePhone",
          p.email::text AS email,
          dh.diagnosis_label AS diagnosis,
          COALESCE(tag_names.names, '') AS tags,
          EXISTS (
            SELECT 1 FROM user_hidden_patients hp
            WHERE hp.user_id = ${context.userId}::uuid
              AND hp.hospital_id = p.hospital_id
              AND hp.patient_id = p.id
          ) AS hidden,
          CASE
            WHEN lower(p.patient_hn) = ${exactHn} THEN 0
            WHEN lower(p.patient_hn) LIKE ${prefixLikePattern(exactHn)} ESCAPE '\\'
              THEN 1
            ELSE 2
          END AS rank,
          p.created_at AS newest,
          ((p.first_name || ' ' || p.last_name) ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedName",
          (p.patient_hn ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedHn",
          (p.nationality::text ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedNationality",
          (${
            normalizedQuery
              ? Prisma.sql`position(${normalizedQuery} in (${phoneNormalizedSql(Prisma.sql`p.mobile_phone`)}) ) > 0`
              : Prisma.sql`FALSE`
          } ) AS "matchedPhone",
          (COALESCE(p.email::text, '') ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedEmail",
          (COALESCE(dh.diagnosis_label, '') ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedDiagnosis",
          (COALESCE(tag_names.names, '') ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedTag"
        FROM patients p
        LEFT JOIN LATERAL (
          SELECT pdh.diagnosis_label
          FROM patient_diagnosis_history pdh
          WHERE pdh.hospital_id = p.hospital_id
            AND pdh.patient_id = p.id
            AND pdh.ended_at IS NULL
          ORDER BY pdh.created_at DESC
          LIMIT 1
        ) dh ON TRUE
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
          AND p.deleted_at IS NULL
          ${hiddenFilter}
          AND (${allTokens})
      )
      SELECT * FROM patient_matches pm
      WHERE TRUE
      ${cursorFilter}
      ORDER BY pm.rank ASC, pm.newest DESC, pm.id DESC
      LIMIT ${limit + 1}
    `);

    const hasMore = rows.length > limit;
    const visibleRows = excludeHidden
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
          })
        : null;
    return { items, nextCursor };
  }

  private async searchLogs(
    context: AuthContext,
    rawQuery: string,
    excludeHidden: boolean,
    cursor: string | null | undefined,
    limit: number,
  ) {
    const parsed = parseQuery(rawQuery);
    if (!parsed.tokens.length) return { items: [], nextCursor: null };
    const cursorValue = cursor ? decodeCursor(cursor) : null;
    const cursorFilter = cursorValue
      ? Prisma.sql`AND (
          (pl.captured_at < ${cursorValue.newest}::timestamptz
            OR (pl.captured_at = ${cursorValue.newest}::timestamptz AND pl.id < ${cursorValue.id}::uuid))
        )`
      : Prisma.empty;
    const hiddenFilter = excludeHidden
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM user_hidden_patients hp
          WHERE hp.user_id = ${context.userId}::uuid
            AND hp.hospital_id = pl.hospital_id
            AND hp.patient_id = pl.patient_id
        )`
      : Prisma.empty;
    const allTokens = Prisma.join(
      parsed.tokens.map((token) => logTokenPredicate(token)),
      ' AND ',
    );

    const rows = await this.prisma.$queryRaw<LogRow[]>(Prisma.sql`
      SELECT
        pl.id,
        pl.patient_id AS "patientId",
        (p.first_name || ' ' || p.last_name) AS "patientName",
        p.patient_hn AS "patientHn",
        pl.captured_at AS "capturedAt",
        (u.first_name || ' ' || u.last_name) AS "capturerName",
        ((u.first_name || ' ' || u.last_name) ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedName",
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
        AND (${allTokens})
        ${cursorFilter}
      ORDER BY pl.captured_at DESC, pl.id DESC
      LIMIT ${limit + 1}
    `);

    const hasMore = rows.length > limit;
    const visibleRows = excludeHidden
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
            rank: 2,
            newest: last.capturedAt.toISOString(),
            id: last.id,
          })
        : null;
    return { items, nextCursor };
  }

  private async searchNotes(
    context: AuthContext,
    rawQuery: string,
    excludeHidden: boolean,
    cursor: string | null | undefined,
    limit: number,
  ) {
    const parsed = parseQuery(rawQuery);
    if (!parsed.tokens.length) return { items: [], nextCursor: null };
    const cursorValue = cursor ? decodeCursor(cursor) : null;
    const cursorFilter = cursorValue
      ? Prisma.sql`AND (
          (n.updated_at < ${cursorValue.newest}::timestamptz
            OR (n.updated_at = ${cursorValue.newest}::timestamptz AND n.id < ${cursorValue.id}::uuid))
        )`
      : Prisma.empty;
    const hiddenFilter = excludeHidden
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM user_hidden_patients hp
          WHERE hp.user_id = ${context.userId}::uuid
            AND hp.hospital_id = n.hospital_id
            AND hp.patient_id = pl.patient_id
        )`
      : Prisma.empty;
    const allTokens = Prisma.join(
      parsed.tokens.map((token) => noteTokenPredicate(token)),
      ' AND ',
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
        (n.current_text ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedText",
        ((u.first_name || ' ' || u.last_name) ILIKE ${likePattern(parsed.fullText)} ESCAPE '\\') AS "matchedAuthor",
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
        AND (${allTokens})
        ${cursorFilter}
      ORDER BY n.updated_at DESC, n.id DESC
      LIMIT ${limit + 1}
    `);

    const hasMore = rows.length > limit;
    const visibleRows = excludeHidden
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
            rank: 2,
            newest: last.updatedAt.toISOString(),
            id: last.id,
          })
        : null;
    return { items, nextCursor };
  }
}

function parseQuery(raw: string): { tokens: SearchToken[]; fullText: string } {
  const query = raw.trim();
  if (!query) return { tokens: [], fullText: '' };
  const phoneLike = /^[+()\d\s-]+$/.test(query) && /\d/.test(query);
  if (phoneLike) {
    return { tokens: [makeToken(query, false)], fullText: query.toLowerCase() };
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
  return { tokens, fullText: query.toLowerCase() };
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

function patientTokenPredicate(token: SearchToken): Prisma.Sql {
  if (token.phoneDigits) {
    return Prisma.sql`(${phonePredicate(token, Prisma.sql`p.mobile_phone`)})`;
  }
  return Prisma.sql`(
    ${textPredicate(token, [Prisma.sql`p.patient_hn`, Prisma.sql`p.first_name`, Prisma.sql`p.last_name`, Prisma.sql`(p.first_name || ' ' || p.last_name)`, Prisma.sql`p.nationality::text`, Prisma.sql`p.email::text`, Prisma.sql`COALESCE(dh.diagnosis_label, '')`, Prisma.sql`COALESCE(tag_names.names, '')`])}
  )`;
}

function logTokenPredicate(token: SearchToken): Prisma.Sql {
  return Prisma.sql`(${textPredicate(token, [Prisma.sql`u.first_name`, Prisma.sql`u.last_name`, Prisma.sql`(u.first_name || ' ' || u.last_name)`])})`;
}

function noteTokenPredicate(token: SearchToken): Prisma.Sql {
  return Prisma.sql`(${textPredicate(token, [Prisma.sql`n.current_text`, Prisma.sql`u.first_name`, Prisma.sql`u.last_name`, Prisma.sql`(u.first_name || ' ' || u.last_name)`])})`;
}

function matchedPatientFields(row: PatientRow): string[] {
  const fields: string[] = [];
  if (row.matchedHn) fields.push('hn');
  if (row.matchedName) fields.push('name');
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
      Number.isNaN(value.rank)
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
