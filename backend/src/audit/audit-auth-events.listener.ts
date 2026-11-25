import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { AuditAction, AuditItemType } from './audit.constants';
import { AuditService } from './audit.service';
import type { AuditEntry } from './audit.types';

interface LoginAuditEvent {
  userId: string | null;
  roleAtTime: AuditEntry['roleAtTime'];
  hospitalId: string | null;
  sessionId: string | null;
  interface: AuditEntry['interface'];
  device: string | null;
  ipAddress: string | null;
  identifierHash?: string;
}

@Injectable()
export class AuditAuthEventsListener {
  constructor(private readonly audit: AuditService) {}

  @OnEvent('auth.login.succeeded', { suppressErrors: false })
  async onLoginSucceeded(event: LoginAuditEvent): Promise<void> {
    await this.audit.record({
      ...event,
      action: AuditAction.LOGIN,
      itemType: AuditItemType.SESSION,
      itemId: event.sessionId,
    });
  }

  @OnEvent('auth.login.failed', { suppressErrors: false })
  async onLoginFailed(event: LoginAuditEvent): Promise<void> {
    await this.audit.record({
      ...event,
      action: AuditAction.LOGIN_FAILED,
      itemType: AuditItemType.AUTHENTICATION,
      changes: event.identifierHash
        ? { identifierHash: event.identifierHash }
        : undefined,
    });
  }

  @OnEvent('auth.logout')
  async onLogout(event: LoginAuditEvent): Promise<void> {
    await this.audit.record({
      ...event,
      action: AuditAction.LOGOUT,
      itemType: AuditItemType.SESSION,
      itemId: event.sessionId,
    });
  }

  @OnEvent('auth.hospital.selected')
  async onHospitalSelected(event: LoginAuditEvent): Promise<void> {
    await this.audit.record({
      ...event,
      action: AuditAction.SWITCHED_HOSPITAL,
      itemType: AuditItemType.HOSPITAL,
      itemId: event.hospitalId,
    });
  }

  @OnEvent('auth.password.changed')
  async onPasswordChanged(event: LoginAuditEvent): Promise<void> {
    await this.audit.record({
      ...event,
      action: AuditAction.PASSWORD_CHANGED,
      itemType: AuditItemType.USER,
      itemId: event.userId,
    });
  }
}
