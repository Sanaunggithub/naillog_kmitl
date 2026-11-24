import type { Prisma } from '@prisma/client';
import type { AuthInterface, AuthRole } from '../auth/auth.types';
import type { AuditAction, AuditItemType } from './audit.constants';

export interface AuditEntry {
  userId: string | null;
  roleAtTime: AuthRole | null;
  hospitalId: string | null;
  sessionId: string | null;
  action: AuditAction;
  itemType: AuditItemType;
  itemId?: string | null;
  patientId?: string | null;
  changes?: Prisma.InputJsonValue | null;
  interface: AuthInterface;
  device?: string | null;
  ipAddress?: string | null;
}
