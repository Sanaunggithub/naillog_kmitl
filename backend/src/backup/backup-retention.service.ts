import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { lstat, realpath, rm } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateBackupRetentionDto } from './backup.dto';

const RETENTION_LOCK = 71_901_207n;
const CLASSIFICATION_LOCK = 71_901_208n;
const DEFAULTS = { daily: 30, monthly: 12 } as const;
type RetentionClass = keyof typeof DEFAULTS;

@Injectable()
export class BackupRetentionService {
  private readonly logger = new Logger(BackupRetentionService.name);
  private readonly root: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.root = resolve(config.get<string>('BACKUP_DIR') ?? '/backups');
  }

  private async lock(tx: Prisma.TransactionClient): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${RETENTION_LOCK})`;
  }

  private async policies(tx: Prisma.TransactionClient) {
    const rows = await tx.backupRetentionPolicy.findMany({
      where: { retentionClass: { in: ['daily', 'monthly'] } },
    });
    const policy = (name: RetentionClass) => {
      const row = rows.find((item) => item.retentionClass === name);
      return {
        keepCount: row?.keepCount ?? DEFAULTS[name],
        enabled: row?.enabled ?? true,
      };
    };
    return { daily: policy('daily'), monthly: policy('monthly') };
  }

  async getPolicies() {
    return this.policies(this.prisma);
  }

  async updatePolicies(
    input: UpdateBackupRetentionDto,
    context: AuthContext,
    request: Request,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx);
      const oldValues = await this.policies(tx);
      for (const retentionClass of ['daily', 'monthly'] as const) {
        await tx.backupRetentionPolicy.upsert({
          where: { retentionClass },
          create: {
            retentionClass,
            keepCount: input[retentionClass],
            enabled: true,
            updatedBy: context.userId,
          },
          update: {
            keepCount: input[retentionClass],
            enabled: true,
            updatedBy: context.userId,
            updatedAt: new Date(),
          },
        });
      }
      const newValues = await this.policies(tx);
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.UPDATED,
          itemType: AuditItemType.BACKUP,
          changes: { old: oldValues, new: newValues },
        },
        tx,
      );
      return newValues;
    });
  }

  async classify(
    tx: Prisma.TransactionClient,
    runId: string,
    completedAt: Date,
  ): Promise<RetentionClass> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CLASSIFICATION_LOCK})`;
    const run = await tx.backupRun.findUniqueOrThrow({
      where: { id: runId },
      select: { triggerType: true },
    });
    if (run.triggerType !== 'scheduled') return 'daily';
    const bangkok = new Date(completedAt.getTime() + 7 * 60 * 60 * 1000);
    const start = new Date(
      Date.UTC(bangkok.getUTCFullYear(), bangkok.getUTCMonth(), 1) -
        7 * 60 * 60 * 1000,
    );
    const end = new Date(
      Date.UTC(bangkok.getUTCFullYear(), bangkok.getUTCMonth() + 1, 1) -
        7 * 60 * 60 * 1000,
    );
    const previous = await tx.backupRun.findFirst({
      where: {
        triggerType: 'scheduled',
        status: 'completed',
        completedAt: { gte: start, lt: end },
        id: { not: runId },
      },
      select: { id: true },
    });
    return previous ? 'daily' : 'monthly';
  }

  async enforce(): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        await this.lock(tx);
        const policies = await this.policies(tx);
        const runs = await tx.backupRun.findMany({
          where: { status: 'completed', expiresAt: null },
          orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
          include: { artifacts: true },
        });
        const newestId = runs[0]?.id;
        const candidates = (['daily', 'monthly'] as const).flatMap((name) =>
          policies[name].enabled
            ? runs
                .filter((run) => run.retentionClass === name)
                .slice(policies[name].keepCount)
            : [],
        );
        candidates.sort(
          (a, b) =>
            (a.completedAt?.getTime() ?? 0) - (b.completedAt?.getTime() ?? 0),
        );
        for (const run of candidates) {
          if (run.id === newestId) continue;
          try {
            await this.removeRunFolder(run.id, run.artifacts);
            await tx.backupRun.updateMany({
              where: { id: run.id, status: 'completed', expiresAt: null },
              data: { expiresAt: new Date() },
            });
          } catch {
            this.logger.error(
              `Could not safely remove expired backup ${run.id}.`,
            );
          }
        }
      },
      { timeout: 600_000 },
    );
  }

  private async removeRunFolder(
    id: string,
    artifacts: Array<{ storageLocation: string | null }>,
  ): Promise<void> {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      throw new Error('Invalid run ID');
    }
    for (const artifact of artifacts) {
      const location = artifact.storageLocation;
      if (
        location &&
        (isAbsolute(location) ||
          location.includes('\\') ||
          !location.startsWith(`${id}/`) ||
          location.split('/').some((part) => part === '..' || part === '.'))
      ) {
        throw new Error('Invalid artifact location');
      }
    }
    const root = await realpath(this.root);
    const folder = join(root, id);
    const path = relative(root, folder);
    if (
      !path ||
      path === '..' ||
      path.startsWith(`..${sep}`) ||
      isAbsolute(path)
    ) {
      throw new Error('Invalid backup folder');
    }
    try {
      const info = await lstat(folder);
      if (!info.isDirectory() || info.isSymbolicLink()) {
        throw new Error('Invalid backup directory');
      }
      const actual = await realpath(folder);
      if (actual !== folder) throw new Error('Invalid backup directory');
      await rm(folder, { recursive: true, force: false });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
}
