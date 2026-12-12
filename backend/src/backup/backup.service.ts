import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { isAbsolute } from 'node:path';
import type { Request } from 'express';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';
import type { BackupComponent, BackupRunner } from './backup-runner';
import { BACKUP_RUNNER } from './backup-runner';
import type { ListBackupsDto } from './backup.dto';
import { BackupRetentionService } from './backup-retention.service';

const BACKUP_LOCK_ID = 71_901_206n;
const BACKUP_COMPONENTS: BackupComponent[] = ['database', 'photo_storage'];
const CRASHED_RUN_SUMMARY =
  'Application restarted while this backup was in progress.';

@Injectable()
export class BackupService implements OnModuleInit {
  private readonly logger = new Logger(BackupService.name);
  private readonly enabled: boolean;
  private readonly cronExpression: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly email: EmailService,
    private readonly retention: BackupRetentionService,
    @Inject(BACKUP_RUNNER) private readonly runner: BackupRunner,
  ) {
    this.enabled = config.get<string>('BACKUP_ENABLED') === 'true';
    this.cronExpression = config.get<string>('BACKUP_CRON') ?? '0 2 * * *';
  }

  async onModuleInit(): Promise<void> {
    this.logger.warn(
      'Backup files contain patient data in plain form; protect backup storage.',
    );
    await this.recoverCrashedRuns();
    if (!this.enabled) return;

    const job = new CronJob(
      this.cronExpression,
      () => void this.startScheduledRun(),
      null,
      false,
      'Asia/Bangkok',
    );
    this.schedulerRegistry.addCronJob('naillog-daily-backup', job);
    job.start();
  }

  async startOnDemand(
    context: AuthContext,
    request: Request,
  ): Promise<{ id: string; status: 'queued' }> {
    const run = await this.createRun('on_demand', context, request);
    setImmediate(() => void this.executeRun(run.id));
    return { id: run.id, status: 'queued' };
  }

  async list(query: ListBackupsDto) {
    const rows = await this.prisma.backupRun.findMany({
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      include: {
        starter: { select: { firstName: true, lastName: true } },
      },
    });
    const hasMore = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    return {
      items: page.map((run) => this.historyItem(run)),
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async get(id: string) {
    const run = await this.prisma.backupRun.findUnique({
      where: { id },
      include: {
        starter: { select: { firstName: true, lastName: true } },
        artifacts: {
          orderBy: { component: 'asc' },
          select: {
            component: true,
            status: true,
            sizeBytes: true,
            checksum: true,
            storageLocation: true,
            errorSummary: true,
          },
        },
      },
    });
    if (!run) throw new NotFoundException();
    return {
      ...this.historyItem(run),
      artifacts: run.artifacts.map((artifact) => ({
        component: artifact.component,
        status: artifact.status,
        sizeBytes: artifact.sizeBytes?.toString() ?? null,
        checksum: artifact.checksum,
        storageLocation: safeRelativeLocation(artifact.storageLocation),
        errorSummary: safeErrorSummary(artifact.errorSummary),
      })),
    };
  }

  async recoverCrashedRuns(): Promise<void> {
    const crashed = await this.prisma.backupRun.findMany({
      where: { status: { in: ['queued', 'running'] } },
      select: { id: true, triggerType: true },
    });
    if (crashed.length === 0) return;
    const ids = crashed.map(({ id }) => id);
    const completedAt = new Date();
    await this.prisma.$transaction([
      this.prisma.backupArtifact.updateMany({
        where: {
          backupRunId: { in: ids },
          status: { in: ['pending', 'running'] },
        },
        data: {
          status: 'failed',
          completedAt,
          errorSummary: CRASHED_RUN_SUMMARY,
        },
      }),
      this.prisma.backupRun.updateMany({
        where: { id: { in: ids }, status: { in: ['queued', 'running'] } },
        data: {
          status: 'failed',
          completedAt,
          errorSummary: CRASHED_RUN_SUMMARY,
        },
      }),
    ]);
    for (const run of crashed) {
      if (run.triggerType === 'scheduled') {
        await this.notifyFailure(run.id, completedAt, CRASHED_RUN_SUMMARY);
      }
    }
  }

  private async createRun(
    triggerType: 'scheduled' | 'on_demand',
    context?: AuthContext,
    request?: Request,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      const locks = await transaction.$queryRaw<Array<{ locked: boolean }>>`
        SELECT pg_try_advisory_xact_lock(${BACKUP_LOCK_ID}) AS locked
      `;
      if (!locks[0]?.locked) throw backupInProgress();

      const activeRun = await transaction.backupRun.findFirst({
        where: { status: { in: ['queued', 'running'] } },
        select: { id: true },
      });
      if (activeRun) throw backupInProgress();

      const run = await transaction.backupRun.create({
        data: {
          backupType: 'full',
          triggerType,
          retentionClass: 'daily',
          status: 'queued',
          startedBy: context?.userId ?? null,
          startedAt: new Date(),
        },
      });
      await transaction.backupArtifact.createMany({
        data: BACKUP_COMPONENTS.map((component) => ({
          backupRunId: run.id,
          component,
          status: 'pending',
        })),
      });
      if (context && request) {
        await this.audit.record(
          {
            ...buildAuditContext(context, request),
            action: AuditAction.BACKUP_STARTED,
            itemType: AuditItemType.BACKUP,
            itemId: run.id,
            changes: { backupType: 'full', triggerType },
          },
          transaction,
        );
      }
      return run;
    });
  }

  private async startScheduledRun(): Promise<void> {
    try {
      const run = await this.createRun('scheduled');
      setImmediate(() => void this.executeRun(run.id));
    } catch (error) {
      if (isBackupInProgress(error)) {
        this.logger.warn(
          'Scheduled backup skipped because another run is active.',
        );
        return;
      }
      this.logger.error('Could not queue scheduled backup.');
    }
  }

  private async executeRun(runId: string): Promise<void> {
    const startedAt = new Date();
    try {
      const started = await this.prisma.backupRun.updateMany({
        where: { id: runId, status: 'queued' },
        data: { status: 'running', startedAt },
      });
      if (started.count !== 1) return;
      await this.prisma.backupArtifact.updateMany({
        where: { backupRunId: runId, status: 'pending' },
        data: { status: 'running', startedAt },
      });

      const result = await this.runner.run(runId, startedAt);
      const completedAt = new Date();
      await this.prisma.$transaction(async (transaction) => {
        const retentionClass =
          result.status === 'completed'
            ? await this.retention.classify(transaction, runId, completedAt)
            : 'daily';
        for (const artifact of result.artifacts) {
          await transaction.backupArtifact.update({
            where: {
              backupRunId_component: {
                backupRunId: runId,
                component: artifact.component,
              },
            },
            data: {
              status: artifact.status,
              storageProvider: 'local',
              storageLocation: safeRelativeLocation(artifact.storageLocation),
              sizeBytes: artifact.sizeBytes,
              checksum: artifact.checksum,
              errorSummary: safeErrorSummary(artifact.errorSummary),
              completedAt,
            },
          });
        }
        await transaction.backupRun.update({
          where: { id: runId },
          data: {
            status: result.status,
            retentionClass,
            completedAt,
            totalSizeBytes: result.totalSizeBytes,
            errorSummary: safeErrorSummary(result.errorSummary),
          },
        });
      });
      if (result.status === 'completed') {
        try {
          await this.retention.enforce();
        } catch {
          this.logger.error('Backup retention enforcement failed.');
        }
      }
      if (result.status !== 'completed') {
        const run = await this.prisma.backupRun.findUnique({
          where: { id: runId },
          select: { triggerType: true },
        });
        if (run?.triggerType === 'scheduled') {
          await this.notifyFailure(
            runId,
            completedAt,
            safeErrorSummary(result.errorSummary) ?? 'Backup failed.',
          );
        }
      }
    } catch {
      await this.failRun(runId, 'Backup execution failed.');
    }
  }

  private async failRun(runId: string, errorSummary: string): Promise<void> {
    const completedAt = new Date();
    const [, updated] = await this.prisma.$transaction([
      this.prisma.backupArtifact.updateMany({
        where: {
          backupRunId: runId,
          status: { in: ['pending', 'running'] },
        },
        data: { status: 'failed', completedAt, errorSummary },
      }),
      this.prisma.backupRun.updateMany({
        where: { id: runId, status: { in: ['queued', 'running'] } },
        data: { status: 'failed', completedAt, errorSummary },
      }),
    ]);
    if (updated.count) {
      const run = await this.prisma.backupRun.findUnique({
        where: { id: runId },
        select: { triggerType: true },
      });
      if (run?.triggerType === 'scheduled') {
        await this.notifyFailure(runId, completedAt, errorSummary);
      }
    }
  }

  private async notifyFailure(
    runId: string,
    completedAt: Date,
    summary: string,
  ): Promise<void> {
    try {
      const grants = await this.prisma.systemAdminGrant.findMany({
        where: {
          revokedAt: null,
          user: { status: 'active' },
          email: { isUserActive: true },
        },
        select: { userId: true, email: { select: { email: true } } },
      });
      const recipients = new Map(
        grants.map((grant) => [grant.userId, grant.email.email]),
      );
      for (const [userId, address] of recipients) {
        let status: 'sent' | 'failed' = 'sent';
        let errorSummary: string | null = null;
        try {
          await this.email.sendNotification({
            email: address,
            subject: 'Naillog scheduled backup failed',
            body: `Scheduled backup failed at ${completedAt.toISOString()}.\n\n${summary}`,
          });
        } catch {
          status = 'failed';
          errorSummary = 'Email delivery failed.';
          this.logger.error('Scheduled backup notification delivery failed.');
        }
        try {
          await this.prisma.backupNotification.create({
            data: {
              backupRunId: runId,
              recipientUserId: userId,
              recipientEmail: address,
              status,
              sentAt: status === 'sent' ? new Date() : null,
              errorSummary,
            },
          });
        } catch {
          this.logger.error('Could not record a backup notification.');
        }
      }
    } catch {
      this.logger.error(
        'Could not notify system administrators of a backup failure.',
      );
    }
  }

  private historyItem(run: {
    id: string;
    backupType: string;
    triggerType: string;
    retentionClass: string;
    status: string;
    expiresAt: Date | null;
    totalSizeBytes: bigint | null;
    startedAt: Date | null;
    completedAt: Date | null;
    errorSummary: string | null;
    starter: { firstName: string; lastName: string } | null;
  }) {
    const durationEnd = run.completedAt ?? new Date();
    return {
      id: run.id,
      startedAt: run.startedAt?.toISOString() ?? null,
      completedAt: run.completedAt?.toISOString() ?? null,
      backupType: run.backupType,
      triggerType: run.triggerType,
      retentionClass: run.retentionClass,
      expiresAt: run.expiresAt?.toISOString() ?? null,
      sizeBytes: run.totalSizeBytes?.toString() ?? null,
      status: run.status,
      startedBy: run.starter
        ? `${run.starter.firstName} ${run.starter.lastName}`.trim()
        : null,
      durationMs: run.startedAt
        ? Math.max(0, durationEnd.getTime() - run.startedAt.getTime())
        : null,
      errorSummary: safeErrorSummary(run.errorSummary),
    };
  }
}

function backupInProgress(): ConflictException {
  return new ConflictException({
    code: 'BACKUP_IN_PROGRESS',
    message: 'A backup is already in progress.',
  });
}

function isBackupInProgress(error: unknown): boolean {
  if (!(error instanceof ConflictException)) return false;
  const response = error.getResponse();
  return (
    typeof response === 'object' &&
    response !== null &&
    'code' in response &&
    response.code === 'BACKUP_IN_PROGRESS'
  );
}

function safeRelativeLocation(location: string | null): string | null {
  if (!location || isAbsolute(location) || location.includes('\\')) return null;
  const segments = location.split('/');
  if (segments.some((segment) => segment === '..' || segment === '.')) {
    return null;
  }
  return location;
}

function safeErrorSummary(summary: string | null): string | null {
  if (!summary) return null;
  return summary
    .replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[connection string redacted]')
    .replace(/\b(password|pgpassword)\s*[=:]\s*[^\s,;]+/gi, '$1=[redacted]')
    .replace(/(?:[A-Za-z]:)?\/(?:[^\s/]+\/)*[^\s/]+/g, '[path redacted]');
}
