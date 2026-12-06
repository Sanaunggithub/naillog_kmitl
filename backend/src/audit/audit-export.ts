import { Readable } from 'node:stream';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

const BATCH_SIZE = 500;
const DEFAULT_MAX_ROWS = 50_000;
const CSV_HEADERS = [
  'time (ISO UTC)',
  'user name',
  'role',
  'hospital',
  'action',
  'item type',
  'item id',
  'patient identifier',
  'interface',
  'IP',
  'device',
  'changes',
];

const AUDIT_EXPORT_SELECT = {
  id: true,
  occurredAt: true,
  userId: true,
  roleAtTime: true,
  hospitalId: true,
  action: true,
  itemType: true,
  itemId: true,
  patientId: true,
  changes: true,
  interface: true,
  ipAddress: true,
  device: true,
} satisfies Prisma.AuditLogSelect;

type ExportEntry = Prisma.AuditLogGetPayload<{
  select: typeof AUDIT_EXPORT_SELECT;
}>;

export function isPatientRecordAuditLog(entry: {
  patientId: string | null;
  itemType: string;
}): boolean {
  return (
    entry.patientId !== null ||
    ['patient', 'photo', 'photo_log', 'note', 'consent'].includes(
      entry.itemType,
    )
  );
}

export type AuditExportRow = readonly (string | null)[];

export function parseAuditExportMaxRows(value?: string): number {
  if (value === undefined) return DEFAULT_MAX_ROWS;
  const maxRows = Number(value);
  if (!Number.isSafeInteger(maxRows) || maxRows < 1) {
    throw new Error('AUDIT_EXPORT_MAX_ROWS must be a positive safe integer');
  }
  return maxRows;
}

export function createAuditCsvStream(
  rows: AsyncIterable<AuditExportRow>,
): Readable {
  async function* csv(): AsyncGenerator<string> {
    yield `\uFEFF${CSV_HEADERS.map(csvCell).join(',')}\r\n`;
    for await (const row of rows) {
      yield `${row.map(csvCell).join(',')}\r\n`;
    }
  }

  return Readable.from(csv());
}

export async function* streamAuditExportRows(
  prisma: PrismaService,
  where: Prisma.AuditLogWhereInput,
  highWaterId: bigint,
  redactPatientChanges: boolean,
): AsyncGenerator<AuditExportRow> {
  let after: Pick<ExportEntry, 'id' | 'occurredAt'> | undefined;

  while (true) {
    const entries = await prisma.auditLog.findMany({
      where: {
        AND: [
          where,
          { id: { lte: highWaterId } },
          ...(after
            ? [
                {
                  OR: [
                    { occurredAt: { lt: after.occurredAt } },
                    {
                      occurredAt: after.occurredAt,
                      id: { lt: after.id },
                    },
                  ],
                },
              ]
            : []),
        ],
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: BATCH_SIZE,
      select: AUDIT_EXPORT_SELECT,
    });
    if (entries.length === 0) return;

    const userIds = [
      ...new Set(entries.flatMap(({ userId }) => (userId ? [userId] : []))),
    ];
    const hospitalIds = [
      ...new Set(
        entries.flatMap(({ hospitalId }) => (hospitalId ? [hospitalId] : [])),
      ),
    ];
    const [users, hospitals] = await Promise.all([
      userIds.length
        ? prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, firstName: true, lastName: true },
          })
        : [],
      hospitalIds.length
        ? prisma.hospital.findMany({
            where: { id: { in: hospitalIds } },
            select: { id: true, nameEn: true },
          })
        : [],
    ]);
    const userNames = new Map<string, string>();
    for (const { id, firstName, lastName } of users) {
      userNames.set(id, `${firstName} ${lastName}`.trim());
    }
    const hospitalNames = new Map<string, string>();
    for (const { id, nameEn } of hospitals) {
      hospitalNames.set(id, nameEn);
    }

    for (const entry of entries) {
      const redactChanges =
        redactPatientChanges && isPatientRecordAuditLog(entry);
      yield [
        entry.occurredAt.toISOString(),
        entry.userId ? (userNames.get(entry.userId) ?? '') : '',
        entry.roleAtTime,
        entry.hospitalId ? (hospitalNames.get(entry.hospitalId) ?? '') : '',
        entry.action,
        entry.itemType,
        entry.itemId,
        entry.patientId,
        entry.interface,
        entry.ipAddress,
        entry.device,
        redactChanges
          ? ''
          : entry.changes === null
            ? ''
            : JSON.stringify(entry.changes),
      ];
    }

    const last = entries.at(-1);
    if (!last || entries.length < BATCH_SIZE) return;
    after = { id: last.id, occurredAt: last.occurredAt };
  }
}

function csvCell(value: string | null): string {
  const text = value ?? '';
  const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}
