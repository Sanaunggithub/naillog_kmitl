import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditAction } from './audit.constants';
import type { AuditEntry } from './audit.types';

type AuditClient = Prisma.TransactionClient | PrismaService;

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(
    entry: AuditEntry,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await this.recordWithClient(entry, tx ?? this.prisma);
  }

  async recordMany(
    entries: AuditEntry[],
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const write = async (client: AuditClient) => {
      for (const entry of entries) this.validate(entry);
      await Promise.all(
        entries.map((entry) => this.recordWithClient(entry, client)),
      );
    };

    if (tx) {
      await write(tx);
      return;
    }
    await this.prisma.$transaction((transaction) => write(transaction));
  }

  private async recordWithClient(
    entry: AuditEntry,
    client: AuditClient,
  ): Promise<void> {
    this.validate(entry);
    await client.auditLog.create({
      data: {
        userId: entry.userId,
        roleAtTime: entry.roleAtTime,
        hospitalId: entry.hospitalId,
        sessionId: entry.sessionId,
        action: entry.action,
        itemType: entry.itemType,
        itemId: entry.itemId ?? null,
        patientId: entry.patientId ?? null,
        ...(entry.changes !== undefined
          ? {
              changes: entry.changes === null ? Prisma.JsonNull : entry.changes,
            }
          : {}),
        interface: entry.interface,
        device: entry.device ?? null,
        ipAddress: entry.ipAddress ?? null,
      },
    });
  }

  private validate(entry: AuditEntry): void {
    const failedLogin = entry.action === AuditAction.LOGIN_FAILED;
    const publicAuthenticationEvent =
      entry.action === AuditAction.PASSWORD_RESET_REQUESTED ||
      entry.action === AuditAction.PASSWORD_RESET;
    if (!entry.userId && !failedLogin && !publicAuthenticationEvent) {
      throw new BadRequestException('Audit actor user is required');
    }
    if (!entry.roleAtTime && !failedLogin && !publicAuthenticationEvent) {
      throw new BadRequestException('Audit actor role is required');
    }
    if (
      !entry.hospitalId &&
      entry.interface !== 'system_admin_web' &&
      !failedLogin &&
      !publicAuthenticationEvent
    ) {
      throw new BadRequestException('Audit hospital is required');
    }
  }
}
