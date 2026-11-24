import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { UsersService } from '../../users/users.service';
import type { AuthContext, AuthInterface, AuthRole } from '../auth.types';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthenticatedRequest } from './request.types';

const ACCESS_COOKIE = 'naillog_access_token';
const INACTIVITY_LIMIT_MS = 30 * 60 * 1000;

interface AccessTokenPayload {
  sub: string;
  sid: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
  ) {}

  async canActivate(executionContext: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      executionContext.getHandler(),
      executionContext.getClass(),
    ]);
    if (isPublic) return true;

    const request = executionContext
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();
    const token = readCookie(request.headers.cookie, ACCESS_COOKIE);
    if (!token) throw new UnauthorizedException();

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }

    if (!payload.sub || !payload.sid) throw new UnauthorizedException();

    const session = await this.prisma.userSession.findFirst({
      where: { id: payload.sid, userId: payload.sub },
      include: {
        user: { select: { status: true } },
      },
    });
    if (!session) throw new UnauthorizedException();

    const now = new Date();
    // FR-SES-01: every session has a 30-day absolute expiry.
    if (session.revokedAt || session.expiresAt <= now) {
      if (!session.revokedAt) {
        await this.revoke(session.id, 'session_expired');
      }
      throw new UnauthorizedException();
    }
    // FR-AUTH-07: non-persistent sessions expire after 30 minutes without activity.
    if (
      !session.keepLoggedIn &&
      now.getTime() - session.lastActiveAt.getTime() > INACTIVITY_LIMIT_MS
    ) {
      await this.revoke(session.id, 'inactive_timeout');
      throw new UnauthorizedException();
    }
    // FR-SES-03, FR-ACC-05, BR-02: re-check current hospital scope and role on every request.
    if (
      session.user.status !== 'active' ||
      !(await this.users.isSessionRoleActive(
        session.userId,
        session.interface as AuthInterface,
        session.currentHospitalId,
        session.currentRole,
      ))
    ) {
      await this.revoke(
        session.id,
        session.user.status === 'active' ? 'role_revoked' : 'user_disabled',
      );
      throw new UnauthorizedException();
    }

    await this.prisma.userSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { lastActiveAt: now },
    });

    request.authContext = {
      userId: session.userId,
      sessionId: session.id,
      interface: session.interface as AuthInterface,
      hospitalId: session.currentHospitalId,
      role:
        session.interface === 'system_admin_web'
          ? 'system_admin'
          : (session.currentRole as AuthRole),
    } satisfies AuthContext;
    return true;
  }

  private async revoke(sessionId: string, reason: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }
}

function readCookie(
  header: string | undefined,
  cookieName: string,
): string | null {
  if (!header) return null;
  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=');
    if (separator < 0 || pair.slice(0, separator).trim() !== cookieName)
      continue;
    try {
      return decodeURIComponent(pair.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}
