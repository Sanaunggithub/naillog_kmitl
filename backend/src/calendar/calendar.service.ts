import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../auth/auth.types';
import type { CalendarDayQueryDto, CalendarQueryDto } from './calendar.dto';
import { PrismaService } from '../prisma/prisma.service';

export interface CalendarDateRow {
  date: string;
  logCount: number;
}

export interface CalendarDayRow {
  id: string;
  capturedAt: Date;
  patientId: string;
  patientName: string;
  patientHn: string;
  capturedById: string;
  capturedByName: string;
  capturedByRole: string;
  photoCount: number;
}

@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  async month(context: AuthContext, query: CalendarQueryDto) {
    const hospitalId = requireHospital(context);
    const timeZone = await this.getTimeZone(context.userId);
    const tagFilter = await this.tagFilter(
      context.userId,
      hospitalId,
      query.tagIds,
    );
    const rows = await this.prisma.$queryRaw<CalendarDateRow[]>(Prisma.sql`
      SELECT
        to_char((pl.captured_at AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS date,
        COUNT(*)::int AS "logCount"
      FROM photo_logs pl
      JOIN patients p
        ON p.id = pl.patient_id
       AND p.hospital_id = pl.hospital_id
      WHERE pl.hospital_id = ${hospitalId}::uuid
        AND pl.status = 'active'
        AND pl.deleted_at IS NULL
        AND p.status = 'active'
        AND p.deleted_at IS NULL
        AND (pl.captured_at AT TIME ZONE ${timeZone})::date >= ${`${query.month}-01`}::date
        AND (pl.captured_at AT TIME ZONE ${timeZone})::date < (${`${query.month}-01`}::date + interval '1 month')
        ${query.scope === 'mine' ? Prisma.sql`AND pl.captured_by = ${context.userId}::uuid` : Prisma.empty}
        ${hiddenFilter(context, query.showHidden)}
        ${tagFilter}
      GROUP BY 1
      ORDER BY 1 ASC
    `);
    return { month: query.month, timeZone, dates: rows };
  }

  async day(context: AuthContext, query: CalendarDayQueryDto) {
    const hospitalId = requireHospital(context);
    if (!isValidIsoDate(query.date)) {
      throw new BadRequestException('"date" must be a valid calendar date');
    }
    const timeZone = await this.getTimeZone(context.userId);
    const tagFilter = await this.tagFilter(
      context.userId,
      hospitalId,
      query.tagIds,
    );
    const rows = await this.prisma.$queryRaw<CalendarDayRow[]>(Prisma.sql`
      SELECT
        pl.id,
        pl.captured_at AS "capturedAt",
        p.id AS "patientId",
        p.first_name || ' ' || p.last_name AS "patientName",
        p.patient_hn AS "patientHn",
        u.id AS "capturedById",
        u.first_name || ' ' || u.last_name AS "capturedByName",
        pl.captured_by_role AS "capturedByRole",
        (
          SELECT COUNT(*)::int
          FROM photos ph
          WHERE ph.hospital_id = pl.hospital_id
            AND ph.patient_id = pl.patient_id
            AND ph.photo_log_id = pl.id
            AND ph.status = 'active'
            AND ph.deleted_at IS NULL
        ) AS "photoCount"
      FROM photo_logs pl
      JOIN patients p
        ON p.id = pl.patient_id
       AND p.hospital_id = pl.hospital_id
      JOIN users u ON u.id = pl.captured_by
      WHERE pl.hospital_id = ${hospitalId}::uuid
        AND pl.status = 'active'
        AND pl.deleted_at IS NULL
        AND p.status = 'active'
        AND p.deleted_at IS NULL
        AND (pl.captured_at AT TIME ZONE ${timeZone})::date = ${query.date}::date
        ${query.scope === 'mine' ? Prisma.sql`AND pl.captured_by = ${context.userId}::uuid` : Prisma.empty}
        ${hiddenFilter(context, query.showHidden)}
        ${tagFilter}
      ORDER BY pl.captured_at DESC, pl.id DESC
    `);
    const tagsByPatient = await this.personalTags(
      context.userId,
      hospitalId,
      rows.map((row) => row.patientId),
    );
    return {
      date: query.date,
      timeZone,
      items: rows.map((row) => ({
        id: row.id,
        capturedAt: row.capturedAt,
        patient: {
          id: row.patientId,
          name: row.patientName,
          patientHn: row.patientHn,
          tags: tagsByPatient.get(row.patientId) ?? [],
        },
        capturedBy: {
          id: row.capturedById,
          name: row.capturedByName,
          role: row.capturedByRole,
        },
        photoCount: row.photoCount,
      })),
    };
  }

  /** The current user's own tags for these patients (BR-06: personal per user per hospital). */
  private async personalTags(
    userId: string,
    hospitalId: string,
    patientIds: string[],
  ) {
    const byPatient = new Map<
      string,
      { id: string; name: string; color: string }[]
    >();
    if (!patientIds.length) return byPatient;
    const assignments = await this.prisma.userTagAssignment.findMany({
      where: {
        userId,
        hospitalId,
        patientId: { in: [...new Set(patientIds)] },
      },
      select: {
        patientId: true,
        tag: { select: { id: true, tagName: true, color: true } },
      },
      orderBy: { tag: { tagName: 'asc' } },
    });
    for (const { patientId, tag } of assignments) {
      const tags = byPatient.get(patientId) ?? [];
      tags.push({ id: tag.id, name: tag.tagName, color: tag.color });
      byPatient.set(patientId, tags);
    }
    return byPatient;
  }

  private async getTimeZone(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timeZone: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user.timeZone || 'Asia/Bangkok';
  }

  private async tagFilter(
    userId: string,
    hospitalId: string,
    tagIds: string[],
  ): Promise<Prisma.Sql> {
    if (!tagIds.length) return Prisma.empty;
    const matchingTags = await this.prisma.userTag.findMany({
      where: { userId, hospitalId, id: { in: tagIds } },
      select: { id: true },
    });
    if (matchingTags.length !== tagIds.length) {
      throw new NotFoundException('Tag not found');
    }
    return Prisma.sql`AND EXISTS (
      SELECT 1
      FROM user_tag_assignments uta
      WHERE uta.user_id = ${userId}::uuid
        AND uta.hospital_id = ${hospitalId}::uuid
        AND uta.patient_id = p.id
        AND uta.tag_id IN (${Prisma.join(tagIds.map((id) => Prisma.sql`${id}::uuid`))})
    )`;
  }
}

function requireHospital(context: AuthContext) {
  if (!context.hospitalId) throw new NotFoundException('Hospital not found');
  return context.hospitalId;
}

function hiddenFilter(context: AuthContext, showHidden: boolean) {
  return showHidden
    ? Prisma.empty
    : Prisma.sql`AND NOT EXISTS (
        SELECT 1
        FROM user_hidden_patients hp
        WHERE hp.user_id = ${context.userId}::uuid
          AND hp.hospital_id = p.hospital_id
          AND hp.patient_id = p.id
      )`;
}

function isValidIsoDate(value: string) {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}
