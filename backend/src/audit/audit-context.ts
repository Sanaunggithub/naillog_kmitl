import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthContext, AuthInterface, AuthRole } from '../auth/auth.types';

type RequestWithAuthContext = Request & { authContext?: AuthContext };

export interface AuditContextSource {
  userId: string | null;
  roleAtTime: AuthRole | null;
  hospitalId: string | null;
  sessionId: string | null;
  interface: AuthInterface;
}

export interface AuditContext extends AuditContextSource {
  device: string | null;
  ipAddress: string | null;
}

export function buildAuditContext(ctx: AuthContext, req: Request): AuditContext;
export function buildAuditContext(
  ctx: AuditContextSource,
  req: Request,
): AuditContext;
export function buildAuditContext(
  ctx: AuthContext | AuditContextSource,
  req: Request,
): AuditContext {
  const request = req as RequestWithAuthContext;
  const roleAtTime = 'role' in ctx ? ctx.role : ctx.roleAtTime;
  if (
    !request.authContext ||
    request.authContext.userId !== ctx.userId ||
    request.authContext.sessionId !== ctx.sessionId ||
    request.authContext.interface !== ctx.interface ||
    request.authContext.hospitalId !== ctx.hospitalId ||
    request.authContext.role !== roleAtTime
  ) {
    throw new UnauthorizedException();
  }

  const userAgent = req.get('user-agent');
  return {
    userId: ctx.userId,
    roleAtTime,
    hospitalId: ctx.hospitalId,
    sessionId: ctx.sessionId,
    interface: ctx.interface,
    device: userAgent?.slice(0, 255) ?? null,
    ipAddress: req.ip ?? null,
  };
}
