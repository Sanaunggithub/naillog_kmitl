import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import type { PatientHistoryQueryDto } from './patient-history.dto';

const HISTORY_ITEM_TYPES = ['patient', 'photo', 'photo_log', 'note', 'consent'];

@Injectable()
export class PatientHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    context: AuthContext,
    patientId: string,
    query: PatientHistoryQueryDto,
  ) {
    const hospitalId = context.hospitalId;
    if (!hospitalId) throw new NotFoundException('Patient not found');
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, hospitalId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const baseWhere: Prisma.AuditLogWhereInput = {
      patientId,
      hospitalId,
      itemType: { in: HISTORY_ITEM_TYPES },
      action: { not: 'VIEW' },
    };
    let cursorWhere: Prisma.AuditLogWhereInput = {};
    if (query.cursor) {
      let cursorId: bigint;
      try {
        cursorId = BigInt(query.cursor);
      } catch {
        throw new BadRequestException('Invalid history cursor');
      }
      const cursorEntry = await this.prisma.auditLog.findFirst({
        where: { ...baseWhere, id: cursorId },
        select: { id: true, occurredAt: true },
      });
      if (!cursorEntry) {
        throw new BadRequestException('Invalid history cursor');
      }
      cursorWhere = {
        OR: [
          { occurredAt: { lt: cursorEntry.occurredAt } },
          {
            occurredAt: cursorEntry.occurredAt,
            id: { lt: cursorEntry.id },
          },
        ],
      };
    }

    const entries = await this.prisma.auditLog.findMany({
      where: { AND: [baseWhere, cursorWhere] },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const hasMore = entries.length > query.limit;
    const page = entries.slice(0, query.limit);
    const userIds = [
      ...new Set(page.flatMap((entry) => (entry.userId ? [entry.userId] : []))),
    ];
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    const usersById = new Map(users.map((user) => [user.id, user]));

    return {
      items: page.map((entry) => {
        const user = entry.userId ? usersById.get(entry.userId) : undefined;
        return {
          id: entry.id.toString(),
          occurredAt: entry.occurredAt,
          action: entry.action,
          itemType: entry.itemType,
          itemId: entry.itemId,
          user: user
            ? {
                id: user.id,
                name: `${user.firstName} ${user.lastName}`,
              }
            : null,
          role: entry.roleAtTime,
          changes: redactChanges(entry.changes),
        };
      }),
      nextCursor: hasMore ? (page.at(-1)?.id.toString() ?? null) : null,
    };
  }
}

function redactChanges(
  value: Prisma.JsonValue | null | undefined,
): Prisma.JsonValue | null | undefined {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactChanges(item) ?? null);
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      /password|token|secret|signature|national.?id|hash|file.?key|storage.?key/i.test(
        key,
      )
        ? '[redacted]'
        : redactChanges(nestedValue),
    ]),
  );
}
