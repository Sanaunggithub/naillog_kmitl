import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Request, Response } from 'express';
import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import bcrypt from 'bcrypt';
import type { Prisma, User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { hashIdentityDocument } from '../common/identity-hash';
import { buildAuditContext } from '../audit/audit-context';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { EmailService } from '../email/email.service';
import { UsersService } from '../users/users.service';
import {
  AuthContext,
  AuthInterface,
  AuthRole,
  HospitalOption,
} from './auth.types';
import { LoginDto } from './dto/login.dto';
import { SwitchContextDto } from './dto/switch-context.dto';

const BCRYPT_COST = 12;
// FR-SES-01 (team decision 2026-12-13): sessions end at a fixed time after login,
// whatever the activity: 3 days with "Keep me logged in", otherwise 24 hours.
const KEEP_LOGGED_IN_SESSION_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const STANDARD_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
// One fixed path so the browser sends the refresh cookie to /auth/refresh and
// /auth/logout whichever login endpoint created it.
const REFRESH_COOKIE_PATH = '/api/v1/auth';
const ACCESS_COOKIE = 'naillog_access_token';
const REFRESH_COOKIE = 'naillog_refresh_token';
const LOGIN_CHOICE_COOKIE = 'naillog_login_choice';
const LOGIN_CHOICE_COOKIE_PATH = '/api/v1/auth/select-hospital';
const GENERIC_LOGIN_ERROR = 'The details you entered are incorrect';
const GENERIC_RESET_ERROR = 'The password reset link is invalid or expired';
const GENERIC_HANDOFF_ERROR = 'The handoff code is invalid or expired';
const SWITCH_CONTEXT_ERROR = 'You are not allowed to switch to this context';
const CONTACT_ADMIN_ERROR =
  'You cannot log in. Please contact your administrator.';
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_LOOKBACK_MS = LOCKOUT_WINDOW_MS * 2;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const PASSWORD_RESET_RATE_WINDOW_MS = 60 * 60 * 1000;
const PASSWORD_RESET_RATE_LIMIT = 5;
const ADMIN_HANDOFF_TTL_MS = 60 * 1000;

class LoginLockoutAuditWriteError extends Error {}

type LoginAttemptClient = Prisma.TransactionClient | PrismaService;

interface LoginLockout {
  lockedAt: Date;
  unlocksAt: Date;
}

type RequestMetadata = Pick<Request, 'headers' | 'ip'>;

interface LoginTicketPayload {
  sub: string;
  purpose: 'hospital-choice';
  interface: AuthInterface;
  keepLoggedIn: boolean;
  nonce: string;
}

interface LoginChoiceBinding {
  purpose: 'hospital-choice-binding';
  interface: AuthInterface;
  nonce: string;
}

interface RefreshPayload {
  sessionId: string;
  token: string;
  signature: string;
}

interface PasswordResetAccount {
  userId: string;
  emailAddressId?: string;
}

interface PasswordResetDelivery {
  email: string;
  token: string;
  expiresAt: Date;
}

interface AdminHandoffCode {
  userId: string;
  hospitalId: string;
  sourceSessionId: string;
  expiresAt: Date;
}

interface SessionCredentials {
  sessionId: string;
  refreshToken: string;
  keepLoggedIn: boolean;
  expiresAt: Date;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtSecret: string;
  private readonly identityHashKey: string;
  private readonly accessTtlSeconds: number;
  private readonly cookieSecure: boolean;
  private readonly frontendUrl: string;
  private readonly adminWebUrl: string;
  private readonly dummyPasswordHash: Promise<string>;
  private readonly handoffCodes = new Map<string, AdminHandoffCode>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly events: EventEmitter2,
    private readonly audit: AuditService,
    private readonly email: EmailService,
  ) {
    this.jwtSecret = this.config.getOrThrow<string>('JWT_SECRET');
    this.identityHashKey = this.config.getOrThrow<string>(
      'NATIONAL_ID_HASH_KEY',
    );
    this.accessTtlSeconds = parseTtlSeconds(
      this.config.get<string>('JWT_ACCESS_TTL', '15m'),
    );
    this.cookieSecure =
      this.config.get<string>('COOKIE_SECURE', 'false').toLowerCase() ===
      'true';
    this.frontendUrl = this.config.getOrThrow<string>('FRONTEND_URL');
    this.adminWebUrl = this.config.get<string>(
      'ADMIN_WEB_URL',
      'http://localhost:3000/admin',
    );
    this.dummyPasswordHash = bcrypt.hash(
      'not-a-real-user-password',
      BCRYPT_COST,
    );
  }

  async login(
    authInterface: AuthInterface,
    input: LoginDto,
    request: RequestMetadata,
    response: Response,
  ) {
    const normalizedIdentifier = input.identifier.trim();
    const identifierHash = hashIdentityDocument(
      normalizedIdentifier,
      this.identityHashKey,
    );
    const found = await this.findUser(authInterface, normalizedIdentifier);
    const user = found?.user ?? null;
    const passwordChangedAt = user?.passwordChangedAt ?? null;
    await this.assertNotLocked(
      user?.id ?? null,
      identifierHash,
      passwordChangedAt,
    );
    const passwordMatches = await bcrypt.compare(
      input.password,
      user?.passwordHash ?? (await this.dummyPasswordHash),
    );
    const metadata = getRequestMetadata(request);

    // FR-AUTH-08: unknown users, wrong passwords, and ineligible interfaces share one response.
    if (!user || !passwordMatches) {
      await this.recordLoginAttempt(
        user?.id ?? null,
        identifierHash,
        authInterface,
        false,
        metadata.ip,
        passwordChangedAt,
      );
      await this.emitLoginEvent(
        'failed',
        {
          userId: user?.id ?? null,
          authInterface,
          hospitalId: null,
          role: null,
          ...metadata,
        },
        request,
        identifierHash,
      );
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    if (user.status !== 'active') {
      // FR-AUTH-12: disclose disabled status only after bcrypt verifies the password.
      await this.recordLoginAttempt(
        user.id,
        identifierHash,
        authInterface,
        false,
        metadata.ip,
        passwordChangedAt,
      );
      await this.emitLoginEvent(
        'failed',
        {
          userId: user.id,
          authInterface,
          hospitalId: null,
          role: null,
          ...metadata,
        },
        request,
        identifierHash,
      );
      throw new UnauthorizedException(CONTACT_ADMIN_ERROR);
    }

    if (found?.emailAddressActive === false) {
      await this.recordLoginAttempt(
        user.id,
        identifierHash,
        authInterface,
        false,
        metadata.ip,
        passwordChangedAt,
      );
      await this.emitLoginEvent(
        'failed',
        {
          userId: user.id,
          authInterface,
          hospitalId: null,
          role: null,
          ...metadata,
        },
        request,
        identifierHash,
      );
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    if (authInterface === 'system_admin_web') {
      const eligible = await this.users.hasSystemAdminGrant(
        user.id,
        found?.emailAddressId,
      );
      if (!eligible) {
        await this.recordLoginAttempt(
          user.id,
          identifierHash,
          authInterface,
          false,
          metadata.ip,
          passwordChangedAt,
        );
        await this.emitLoginEvent(
          'failed',
          {
            userId: user.id,
            authInterface,
            hospitalId: null,
            role: null,
            ...metadata,
          },
          request,
          identifierHash,
        );
        throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
      }

      await this.recordLoginAttempt(
        user.id,
        identifierHash,
        authInterface,
        true,
        metadata.ip,
        passwordChangedAt,
      );
      const sessionId = await this.createSession(
        user.id,
        authInterface,
        null,
        'system_admin',
        input.keepLoggedIn ?? false,
        metadata,
        request,
        response,
      );
      await this.emitLoginEvent(
        'succeeded',
        {
          userId: user.id,
          authInterface,
          hospitalId: null,
          role: 'system_admin',
          sessionId,
          ...metadata,
        },
        request,
      );
      return { requiresHospitalChoice: false };
    }

    const eligibleHospitals = await this.users.getEligibleHospitals(
      user.id,
      authInterface,
    );
    // FR-AUTH-04: a license match is usable only when an active doctor role exists.
    if (
      found?.isMedicalLicense &&
      !eligibleHospitals.some((hospital) => hospital.roles.includes('doctor'))
    ) {
      await this.recordLoginAttempt(
        user.id,
        identifierHash,
        authInterface,
        false,
        metadata.ip,
        passwordChangedAt,
      );
      await this.emitLoginEvent(
        'failed',
        {
          userId: user.id,
          authInterface,
          hospitalId: null,
          role: null,
          ...metadata,
        },
        request,
        identifierHash,
      );
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
    if (eligibleHospitals.length === 0) {
      const hasEligibleRole = await this.users.hasAnyActiveHospitalRole(
        user.id,
      );
      const isSystemAdmin = await this.users.hasSystemAdminGrant(user.id);
      await this.recordLoginAttempt(
        user.id,
        identifierHash,
        authInterface,
        false,
        metadata.ip,
        passwordChangedAt,
      );
      await this.emitLoginEvent(
        'failed',
        {
          userId: user.id,
          authInterface,
          hospitalId: null,
          role: null,
          ...metadata,
        },
        request,
        identifierHash,
      );
      if (!hasEligibleRole && !isSystemAdmin) {
        throw new UnauthorizedException(CONTACT_ADMIN_ERROR);
      }
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    // FR-AUTH-05: a multi-hospital account receives a short-lived choice ticket.
    if (eligibleHospitals.length > 1) {
      await this.recordLoginAttempt(
        user.id,
        identifierHash,
        authInterface,
        true,
        metadata.ip,
        passwordChangedAt,
      );
      const nonce = randomBytes(32).toString('base64url');
      const loginTicket = await this.jwt.signAsync(
        {
          sub: user.id,
          purpose: 'hospital-choice',
          interface: authInterface,
          keepLoggedIn: input.keepLoggedIn ?? false,
          nonce,
        } satisfies LoginTicketPayload,
        { expiresIn: 300 },
      );
      const bindingToken = await this.jwt.signAsync(
        {
          purpose: 'hospital-choice-binding',
          interface: authInterface,
          nonce,
        } satisfies LoginChoiceBinding,
        { expiresIn: 300 },
      );
      this.clearCookies(response);
      this.setLoginChoiceCookie(response, request, bindingToken);
      return {
        requiresHospitalChoice: true,
        loginTicket,
        hospitals: eligibleHospitals,
      };
    }

    const hospital = eligibleHospitals[0];
    const role = startingRole(hospital.roles, authInterface);
    await this.recordLoginAttempt(
      user.id,
      identifierHash,
      authInterface,
      true,
      metadata.ip,
      passwordChangedAt,
    );
    const sessionId = await this.createSession(
      user.id,
      authInterface,
      hospital,
      role,
      input.keepLoggedIn ?? false,
      metadata,
      request,
      response,
    );
    await this.emitLoginEvent(
      'succeeded',
      {
        userId: user.id,
        authInterface,
        hospitalId: hospital.id,
        role,
        sessionId,
        ...metadata,
      },
      request,
    );
    return {
      requiresHospitalChoice: false,
      hospital: { id: hospital.id, name: hospital.name },
      role,
    };
  }

  async selectHospital(
    loginTicket: string,
    hospitalId: string,
    request: RequestMetadata,
    response: Response,
  ) {
    let payload: LoginTicketPayload;
    try {
      payload = await this.jwt.verifyAsync<LoginTicketPayload>(loginTicket);
    } catch {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
    const bindingToken = readCookie(
      request.headers.cookie,
      LOGIN_CHOICE_COOKIE,
    );
    if (!bindingToken) throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    let binding: LoginChoiceBinding;
    try {
      binding = await this.jwt.verifyAsync<LoginChoiceBinding>(bindingToken);
    } catch {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
    if (
      payload.purpose !== 'hospital-choice' ||
      !payload.sub ||
      typeof payload.keepLoggedIn !== 'boolean' ||
      typeof payload.nonce !== 'string' ||
      binding.purpose !== 'hospital-choice-binding' ||
      binding.interface !== payload.interface ||
      binding.nonce !== payload.nonce ||
      (payload.interface !== 'app' &&
        payload.interface !== 'hospital_admin_web')
    ) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, status: true },
    });
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
    const hospitals = await this.users.getEligibleHospitals(
      user.id,
      payload.interface,
    );
    const hospital = hospitals.find((item) => item.id === hospitalId);
    if (!hospital) throw new UnauthorizedException(GENERIC_LOGIN_ERROR);

    const role = startingRole(hospital.roles, payload.interface);
    const metadata = getRequestMetadata(request);
    const sessionId = await this.createSession(
      user.id,
      payload.interface,
      hospital,
      role,
      payload.keepLoggedIn === true,
      metadata,
      request,
      response,
    );
    const auditContext = this.createTrustedAuditContext(
      user.id,
      payload.interface,
      hospital.id,
      role,
      sessionId,
      request,
    );
    await this.events.emitAsync('auth.login.succeeded', auditContext);
    await this.events.emitAsync('auth.hospital.selected', auditContext);
    this.clearLoginChoiceCookie(response);
    return {
      requiresHospitalChoice: false,
      hospital: { id: hospital.id, name: hospital.name },
      role,
    };
  }

  async refresh(request: RequestMetadata, response: Response): Promise<void> {
    const rawToken = readCookie(request.headers.cookie, REFRESH_COOKIE);
    if (!rawToken) throw new UnauthorizedException();

    const parsed = this.parseRefreshToken(rawToken);
    if (!parsed) throw new UnauthorizedException();
    const session = await this.prisma.userSession.findUnique({
      where: { id: parsed.sessionId },
      include: { user: { select: { status: true } } },
    });
    if (!session) throw new UnauthorizedException();

    const suppliedHash = hashToken(rawToken);
    if (session.refreshTokenHash !== suppliedHash) {
      await this.revokeSession(session.id, 'refresh_token_reuse');
      throw new UnauthorizedException();
    }
    const now = new Date();
    if (
      session.revokedAt ||
      session.expiresAt <= now ||
      session.user.status !== 'active' ||
      !(await this.users.isSessionRoleActive(
        session.userId,
        session.interface as AuthInterface,
        session.currentHospitalId,
        session.currentRole,
      ))
    ) {
      await this.revokeSession(session.id, 'refresh_rejected');
      throw new UnauthorizedException();
    }

    const nextToken = this.createRefreshToken(session.id);
    const updated = await this.prisma.userSession.updateMany({
      where: {
        id: session.id,
        refreshTokenHash: suppliedHash,
        revokedAt: null,
      },
      data: {
        refreshTokenHash: hashToken(nextToken),
        lastActiveAt: now,
      },
    });
    if (updated.count !== 1) {
      await this.revokeSession(session.id, 'refresh_token_reuse');
      throw new UnauthorizedException();
    }

    const accessToken = await this.createAccessToken(
      session.userId,
      session.id,
    );
    this.setCookies(response, accessToken, nextToken, session.expiresAt);
  }

  async logout(context: AuthContext, request: Request, response: Response) {
    // FR-SES-02: revoke the session before clearing the browser cookies.
    await this.revokeSession(context.sessionId, 'logout');
    await this.events.emitAsync(
      'auth.logout',
      buildAuditContext(context, request),
    );
    this.clearCookies(response);
    return { success: true };
  }

  async changePassword(
    context: AuthContext,
    currentPassword: string,
    newPassword: string,
    request: Request,
    response: Response,
  ) {
    // FR-PI-07: new passwords require letters, numbers, and at least eight characters.
    if (
      newPassword.length < 8 ||
      !/\p{L}/u.test(newPassword) ||
      !/\p{N}/u.test(newPassword)
    ) {
      throw new BadRequestException(
        'Password must be at least 8 characters and contain letters and numbers',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: context.userId },
      select: { passwordHash: true },
    });
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
    const now = new Date();
    // FR-SES-01: revoke every session so all devices must authenticate again.
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: context.userId },
        data: { passwordHash, passwordChangedAt: now },
      }),
      this.prisma.userSession.updateMany({
        where: { userId: context.userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'password_changed' },
      }),
    ]);
    await this.events.emitAsync(
      'auth.password.changed',
      buildAuditContext(context, request),
    );
    this.clearCookies(response);
    return { success: true };
  }

  async forgotPassword(
    identifierInput: unknown,
    request: RequestMetadata,
  ): Promise<{ message: string }> {
    const identifier =
      typeof identifierInput === 'string' ? identifierInput.trim() : '';
    const identifierHash = hashIdentityDocument(
      identifier,
      this.identityHashKey,
    );
    const metadata = getRequestMetadata(request);

    const deliveries = await this.prisma.$transaction(async (tx) => {
      if (metadata.ip) {
        const ipLockId = advisoryLockId(`password-reset-ip:${metadata.ip}`);
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${ipLockId}) IS NULL`;
        const ipCutoff = new Date(Date.now() - PASSWORD_RESET_RATE_WINDOW_MS);
        const ipRequests = await tx.auditLog.count({
          where: {
            ipAddress: metadata.ip,
            action: AuditAction.PASSWORD_RESET_REQUESTED,
            occurredAt: { gte: ipCutoff },
          },
        });
        if (ipRequests >= PASSWORD_RESET_RATE_LIMIT) {
          await this.recordPasswordResetRequestAudit(
            tx,
            null,
            identifierHash,
            metadata,
          );
          return [];
        }
      }

      const account = await this.findPasswordResetAccount(identifier, tx);
      if (account) {
        const accountLockId = advisoryLockId(
          `password-reset-user:${account.userId}`,
        );
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(${accountLockId}) IS NULL`;
      }

      const cutoff = new Date(Date.now() - PASSWORD_RESET_RATE_WINDOW_MS);
      const [accountRequests, ipRequests] = await Promise.all([
        account
          ? tx.auditLog.count({
              where: {
                userId: account.userId,
                action: AuditAction.PASSWORD_RESET_REQUESTED,
                occurredAt: { gte: cutoff },
              },
            })
          : Promise.resolve(0),
        metadata.ip
          ? tx.auditLog.count({
              where: {
                ipAddress: metadata.ip,
                action: AuditAction.PASSWORD_RESET_REQUESTED,
                occurredAt: { gte: cutoff },
              },
            })
          : Promise.resolve(0),
      ]);
      const currentUser = account
        ? await tx.user.findUnique({
            where: { id: account.userId },
            select: { status: true },
          })
        : null;
      let recipientEmails: string[] = [];
      if (currentUser?.status === 'active' && account) {
        if (account.emailAddressId) {
          const address = await tx.userEmailAddress.findFirst({
            where: {
              id: account.emailAddressId,
              userId: account.userId,
              isUserActive: true,
            },
            select: { email: true },
          });
          if (address) recipientEmails = [address.email];
        } else {
          const addresses = await tx.userEmailAddress.findMany({
            where: { userId: account.userId, isUserActive: true },
            select: { email: true },
            orderBy: { createdAt: 'asc' },
          });
          recipientEmails = addresses.map(({ email }) => email);
        }
      }

      const canSend =
        currentUser?.status === 'active' &&
        recipientEmails.length > 0 &&
        accountRequests < PASSWORD_RESET_RATE_LIMIT &&
        ipRequests < PASSWORD_RESET_RATE_LIMIT;
      await this.recordPasswordResetRequestAudit(
        tx,
        account?.userId ?? null,
        identifierHash,
        metadata,
      );

      if (!canSend || !account) return [];

      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
      const created: PasswordResetDelivery[] = [];
      for (const email of [...new Set(recipientEmails)]) {
        const token = randomBytes(32).toString('base64url');
        await tx.passwordResetToken.create({
          data: {
            userId: account.userId,
            tokenHash: hashToken(token),
            sentTo: email,
            expiresAt,
            requestedIp: metadata.ip ?? null,
          },
        });
        created.push({ email, token, expiresAt });
      }
      return created;
    });

    for (const delivery of deliveries) {
      const resetUrl = new URL('/reset-password', this.frontendUrl);
      resetUrl.searchParams.set('token', delivery.token);
      try {
        await this.email.sendPasswordReset({
          email: delivery.email,
          resetLink: resetUrl.toString(),
          expiresAt: delivery.expiresAt,
        });
      } catch {
        this.logger.error('Failed to send password reset email.');
      }
    }

    return {
      message:
        'If an account matches the identifier, password reset instructions will be sent.',
    };
  }

  async resetPassword(
    tokenInput: unknown,
    newPasswordInput: unknown,
    request: RequestMetadata,
  ): Promise<{ success: true }> {
    if (typeof tokenInput !== 'string' || tokenInput.length === 0) {
      throw new BadRequestException(GENERIC_RESET_ERROR);
    }

    const now = new Date();
    const tokenHash = hashToken(tokenInput);
    const candidate = await this.prisma.passwordResetToken.findFirst({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    if (!candidate) throw new BadRequestException(GENERIC_RESET_ERROR);

    if (
      typeof newPasswordInput !== 'string' ||
      newPasswordInput.length < 8 ||
      !/\p{L}/u.test(newPasswordInput) ||
      !/\p{N}/u.test(newPasswordInput)
    ) {
      throw new BadRequestException(
        'Password must be at least 8 characters and contain letters and numbers',
      );
    }

    const passwordHash = await bcrypt.hash(newPasswordInput, BCRYPT_COST);
    const metadata = getRequestMetadata(request);
    await this.prisma.$transaction(async (tx) => {
      const resetToken = await tx.passwordResetToken.findFirst({
        where: {
          id: candidate.id,
          tokenHash,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { id: true, userId: true },
      });
      if (!resetToken) throw new BadRequestException(GENERIC_RESET_ERROR);

      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          id: resetToken.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException(GENERIC_RESET_ERROR);
      }

      const changedAt = new Date();
      await tx.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash, passwordChangedAt: changedAt },
      });
      const revokedSessions = await tx.userSession.updateMany({
        where: { userId: resetToken.userId, revokedAt: null },
        data: { revokedAt: changedAt, revokedReason: 'password_reset' },
      });
      const invalidatedTokens = await tx.passwordResetToken.updateMany({
        where: {
          userId: resetToken.userId,
          id: { not: resetToken.id },
          usedAt: null,
        },
        data: { usedAt: changedAt },
      });
      await this.audit.record(
        {
          userId: resetToken.userId,
          roleAtTime: null,
          hospitalId: null,
          sessionId: null,
          action: AuditAction.PASSWORD_RESET,
          itemType: AuditItemType.USER,
          itemId: resetToken.userId,
          changes: {
            revokedSessions: revokedSessions.count,
            invalidatedTokens: invalidatedTokens.count,
          },
          interface: 'app',
          device: metadata.device,
          ipAddress: metadata.ip ?? null,
        },
        tx,
      );
    });

    return { success: true };
  }

  async createAdminHandoff(
    context: AuthContext,
    request: Request,
  ): Promise<{ handoffUrl: string }> {
    if (context.interface !== 'app' || !context.hospitalId) {
      throw new ForbiddenException();
    }
    const roleCount = await this.prisma.hospitalMembership.count({
      where: {
        userId: context.userId,
        hospitalId: context.hospitalId,
        status: 'active',
        hospital: { status: 'active', deletedAt: null },
        roles: {
          some: { role: 'hospital_admin', revokedAt: null },
        },
      },
    });
    if (roleCount === 0) throw new ForbiddenException();

    const code = randomBytes(32).toString('base64url');
    const codeHash = hashToken(code);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ADMIN_HANDOFF_TTL_MS);
    const auditContext = buildAuditContext(context, request);
    await this.prisma.$transaction((tx) =>
      this.audit.record(
        {
          ...auditContext,
          action: AuditAction.ADMIN_HANDOFF_ISSUED,
          itemType: AuditItemType.AUTHENTICATION,
          changes: { expiresInSeconds: 60 },
        },
        tx,
      ),
    );

    for (const [storedHash, storedCode] of this.handoffCodes) {
      if (storedCode.expiresAt <= now) this.handoffCodes.delete(storedHash);
    }
    this.handoffCodes.set(codeHash, {
      userId: context.userId,
      hospitalId: context.hospitalId,
      sourceSessionId: context.sessionId,
      expiresAt,
    });

    const handoffUrl = new URL(this.adminWebUrl);
    handoffUrl.searchParams.set('code', code);
    return { handoffUrl: handoffUrl.toString() };
  }

  async exchangeAdminHandoff(
    codeInput: unknown,
    request: RequestMetadata,
    response: Response,
  ): Promise<{ success: true }> {
    const codeHash =
      typeof codeInput === 'string' ? hashToken(codeInput) : hashToken('');
    const handoff = this.handoffCodes.get(codeHash);
    this.handoffCodes.delete(codeHash);
    const now = new Date();
    if (!handoff || handoff.expiresAt <= now) {
      throw new UnauthorizedException(GENERIC_HANDOFF_ERROR);
    }

    const metadata = getRequestMetadata(request);
    const credentials = await this.prisma.$transaction(async (tx) => {
      const sourceSession = await tx.userSession.findFirst({
        where: {
          id: handoff.sourceSessionId,
          userId: handoff.userId,
          interface: 'app',
          currentHospitalId: handoff.hospitalId,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        include: {
          user: { select: { status: true } },
          membership: {
            include: {
              hospital: { select: { status: true, deletedAt: true } },
              roles: {
                where: { role: 'hospital_admin', revokedAt: null },
                select: { id: true },
              },
            },
          },
        },
      });
      if (
        !sourceSession ||
        sourceSession.user.status !== 'active' ||
        !sourceSession.membership ||
        sourceSession.membership.status !== 'active' ||
        sourceSession.membership.hospital.status !== 'active' ||
        sourceSession.membership.hospital.deletedAt ||
        sourceSession.membership.roles.length === 0
      ) {
        throw new UnauthorizedException(GENERIC_HANDOFF_ERROR);
      }

      const created = await this.createSessionRecord(
        tx,
        handoff.userId,
        'hospital_admin_web',
        { id: handoff.hospitalId },
        'hospital_admin',
        sourceSession.keepLoggedIn,
        metadata,
        // The admin session must not outlive the app session it came from.
        sourceSession.expiresAt,
      );
      await this.audit.record(
        {
          userId: handoff.userId,
          roleAtTime: 'hospital_admin',
          hospitalId: handoff.hospitalId,
          sessionId: created.sessionId,
          action: AuditAction.ADMIN_HANDOFF_EXCHANGED,
          itemType: AuditItemType.SESSION,
          itemId: created.sessionId,
          interface: 'hospital_admin_web',
          device: metadata.device,
          ipAddress: metadata.ip ?? null,
        },
        tx,
      );
      return created;
    });

    const accessToken = await this.createAccessToken(
      handoff.userId,
      credentials.sessionId,
    );
    this.setCookies(
      response,
      accessToken,
      credentials.refreshToken,
      credentials.expiresAt,
    );
    return { success: true };
  }

  async getMe(context: AuthContext) {
    const [user, currentHospital, systemAdminEmail] = await Promise.all([
      this.users.getProfile(context.userId),
      context.hospitalId
        ? this.prisma.hospital.findUnique({
            where: { id: context.hospitalId },
            select: { id: true, nameEn: true },
          })
        : Promise.resolve(null),
      context.interface === 'system_admin_web'
        ? this.prisma.userEmailAddress.findFirst({
            where: {
              userId: context.userId,
              isUserActive: true,
              systemAdminGrants: { some: { revokedAt: null } },
            },
            orderBy: { createdAt: 'asc' },
            select: { email: true },
          })
        : Promise.resolve(null),
    ]);
    return {
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        title: user.title,
        ...(context.interface === 'system_admin_web'
          ? { email: systemAdminEmail?.email ?? null }
          : {}),
      },
      interface: context.interface,
      hospital: currentHospital
        ? { id: currentHospital.id, name: currentHospital.nameEn }
        : null,
      role: context.role,
      hospitals: user.hospitalMemberships.map((membership) => ({
        id: membership.hospital.id,
        name: membership.hospital.nameEn,
        roles: membership.roles.map(({ role }) => role as AuthRole),
      })),
    };
  }

  async switchContext(
    context: AuthContext,
    input: SwitchContextDto,
    request: RequestMetadata,
  ) {
    if (context.interface === 'system_admin_web') {
      throw new ForbiddenException(SWITCH_CONTEXT_ERROR);
    }
    if (!input.hospitalId && !input.role) {
      throw new BadRequestException('Provide a hospitalId or role');
    }

    const hospitalId = input.hospitalId ?? context.hospitalId;
    if (!hospitalId) throw new ForbiddenException(SWITCH_CONTEXT_ERROR);
    const hospitals = await this.users.getEligibleHospitals(
      context.userId,
      context.interface,
    );
    const hospital = hospitals.find(({ id }) => id === hospitalId);
    if (!hospital) throw new ForbiddenException(SWITCH_CONTEXT_ERROR);

    const role =
      input.role ??
      (input.hospitalId
        ? startingRole(hospital.roles, context.interface)
        : context.role);
    if (!hospital.roles.includes(role as AuthRole)) {
      throw new ForbiddenException(SWITCH_CONTEXT_ERROR);
    }

    const oldContext = {
      hospitalId: context.hospitalId,
      role: context.role,
    };
    const newContext = { hospitalId: hospital.id, role: role as AuthRole };
    const hospitalChanged = oldContext.hospitalId !== newContext.hospitalId;
    const roleChanged = oldContext.role !== newContext.role;
    const metadata = getRequestMetadata(request);

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.userSession.updateMany({
        where: {
          id: context.sessionId,
          userId: context.userId,
          revokedAt: null,
        },
        data: {
          currentHospitalId: newContext.hospitalId,
          currentRole: newContext.role,
        },
      });
      if (updated.count !== 1) {
        throw new ForbiddenException(SWITCH_CONTEXT_ERROR);
      }

      if (!hospitalChanged && !roleChanged) return;
      await this.audit.record(
        {
          userId: context.userId,
          roleAtTime: context.role,
          hospitalId: context.hospitalId,
          sessionId: context.sessionId,
          action: hospitalChanged
            ? AuditAction.SWITCHED_HOSPITAL
            : AuditAction.SWITCHED_ROLE,
          itemType: AuditItemType.SESSION,
          itemId: context.sessionId,
          changes: { old: oldContext, new: newContext },
          interface: context.interface,
          device: metadata.device,
          ipAddress: metadata.ip ?? null,
        },
        tx,
      );
    });

    return this.getMe({
      ...context,
      hospitalId: newContext.hospitalId,
      role: newContext.role,
    });
  }

  private async findUser(
    authInterface: AuthInterface,
    identifier: string,
  ): Promise<{
    user: User;
    emailAddressId?: string;
    emailAddressActive?: boolean;
    isMedicalLicense: boolean;
  } | null> {
    if (authInterface === 'system_admin_web' && !isEmail(identifier)) {
      return null;
    }
    if (isEmail(identifier)) {
      const found = await this.users.findByEmail(identifier);
      return found ? { ...found, isMedicalLicense: false } : null;
    }

    const identityUser = await this.users.findByIdentityDocumentHash(
      hashIdentityDocument(identifier, this.identityHashKey),
    );
    if (identityUser) return { user: identityUser, isMedicalLicense: false };

    if (authInterface === 'app') {
      const licenseUser = await this.users.findByMedicalLicense(identifier);
      if (licenseUser) return { user: licenseUser, isMedicalLicense: true };
    }
    return null;
  }

  private async findPasswordResetAccount(
    identifier: string,
    client: LoginAttemptClient,
  ): Promise<PasswordResetAccount | null> {
    if (isEmail(identifier)) {
      const addresses = await client.userEmailAddress.findMany({
        where: { email: identifier },
        select: {
          id: true,
          isUserActive: true,
          user: { select: { id: true, status: true } },
        },
      });
      const match =
        addresses.find(
          ({ user, isUserActive }) => user.status === 'active' && isUserActive,
        ) ??
        addresses.find(({ user }) => user.status === 'active') ??
        addresses[0];
      return match ? { userId: match.user.id, emailAddressId: match.id } : null;
    }

    const identityHash = hashIdentityDocument(identifier, this.identityHashKey);
    const identityMatches = await client.user.findMany({
      where: { identityDocumentNumberHash: identityHash },
      select: { id: true, status: true },
    });
    const identityMatch =
      identityMatches.find(({ status }) => status === 'active') ??
      identityMatches[0];
    if (identityMatch) return { userId: identityMatch.id };

    const licenseHash = hashIdentityDocument(identifier, this.identityHashKey);
    const licenseMatches = await client.user.findMany({
      where: { medicalLicenseNumber: { not: null } },
      select: { id: true, status: true, medicalLicenseNumber: true },
    });
    const matchesLicense = (user: { medicalLicenseNumber: string | null }) =>
      user.medicalLicenseNumber !== null &&
      hashesMatch(
        licenseHash,
        hashIdentityDocument(user.medicalLicenseNumber, this.identityHashKey),
      );
    const matchedLicense =
      licenseMatches.find(
        (user) => user.status === 'active' && matchesLicense(user),
      ) ?? licenseMatches.find(matchesLicense);
    return matchedLicense ? { userId: matchedLicense.id } : null;
  }

  private async recordPasswordResetRequestAudit(
    tx: Prisma.TransactionClient,
    userId: string | null,
    identifierHash: string,
    metadata: ReturnType<typeof getRequestMetadata>,
  ): Promise<void> {
    await this.audit.record(
      {
        userId,
        roleAtTime: null,
        hospitalId: null,
        sessionId: null,
        action: AuditAction.PASSWORD_RESET_REQUESTED,
        itemType: AuditItemType.AUTHENTICATION,
        changes: { identifierHash },
        interface: 'app',
        device: metadata.device,
        ipAddress: metadata.ip ?? null,
      },
      tx,
    );
  }

  private async createSession(
    userId: string,
    authInterface: AuthInterface,
    hospital: Pick<HospitalOption, 'id'> | null,
    role: AuthRole,
    keepLoggedIn: boolean,
    metadata: { ip: string | undefined; device: string | null },
    request: RequestMetadata,
    response: Response,
  ): Promise<string> {
    const credentials = await this.createSessionRecord(
      this.prisma,
      userId,
      authInterface,
      hospital,
      role,
      keepLoggedIn,
      metadata,
    );
    const accessToken = await this.createAccessToken(
      userId,
      credentials.sessionId,
    );
    this.setCookies(
      response,
      accessToken,
      credentials.refreshToken,
      credentials.expiresAt,
    );
    return credentials.sessionId;
  }

  private async createSessionRecord(
    client: LoginAttemptClient,
    userId: string,
    authInterface: AuthInterface,
    hospital: Pick<HospitalOption, 'id'> | null,
    role: AuthRole,
    keepLoggedIn: boolean,
    metadata: { ip: string | undefined; device: string | null },
    latestExpiresAt?: Date,
  ): Promise<SessionCredentials> {
    const now = new Date();
    const ttlMs = keepLoggedIn
      ? KEEP_LOGGED_IN_SESSION_TTL_MS
      : STANDARD_SESSION_TTL_MS;
    let expiresAt = new Date(now.getTime() + ttlMs);
    if (latestExpiresAt && latestExpiresAt < expiresAt) {
      expiresAt = latestExpiresAt;
    }
    const sessionId = randomUUID();
    const refreshToken = this.createRefreshToken(sessionId);
    const sessionRole = authInterface === 'system_admin_web' ? null : role;
    await client.userSession.create({
      data: {
        id: sessionId,
        userId,
        interface: authInterface,
        refreshTokenHash: hashToken(refreshToken),
        keepLoggedIn,
        currentHospitalId: hospital?.id ?? null,
        currentRole: sessionRole,
        deviceLabel: metadata.device,
        ipAddress: metadata.ip,
        createdAt: now,
        lastActiveAt: now,
        expiresAt,
      },
    });
    await client.user.update({
      where: { id: userId },
      data: { lastLoginAt: now },
    });
    return { sessionId, refreshToken, keepLoggedIn, expiresAt };
  }

  private async createAccessToken(
    userId: string,
    sessionId: string,
  ): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, sid: sessionId },
      { expiresIn: this.accessTtlSeconds },
    );
  }

  private createRefreshToken(sessionId: string): string {
    const token = randomBytes(32).toString('base64url');
    const signature = createHmac('sha256', this.jwtSecret)
      .update(`${sessionId}.${token}`)
      .digest('base64url');
    return `${sessionId}.${token}.${signature}`;
  }

  private parseRefreshToken(value: string): RefreshPayload | null {
    const parts = value.split('.');
    if (parts.length !== 3) return null;
    const [sessionId, token, signature] = parts;
    if (
      !/^[0-9a-f-]{36}$/i.test(sessionId) ||
      !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      !/^[A-Za-z0-9_-]{43}$/.test(signature)
    ) {
      return null;
    }
    const expected = createHmac('sha256', this.jwtSecret)
      .update(`${sessionId}.${token}`)
      .digest();
    let provided: Buffer;
    try {
      provided = Buffer.from(signature, 'base64url');
    } catch {
      return null;
    }
    if (
      provided.length !== expected.length ||
      !timingSafeEqual(provided, expected)
    ) {
      return null;
    }
    return { sessionId, token, signature };
  }

  private setCookies(
    response: Response,
    accessToken: string,
    refreshToken: string,
    sessionExpiresAt: Date,
  ): void {
    const shared = {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax' as const,
    };
    response.cookie(ACCESS_COOKIE, accessToken, {
      ...shared,
      path: '/',
      maxAge: this.accessTtlSeconds * 1000,
    });
    response.cookie(REFRESH_COOKIE, refreshToken, {
      ...shared,
      path: REFRESH_COOKIE_PATH,
      // Persistent for both session kinds, so closing the browser does not log
      // the user out before the session's own expiry.
      maxAge: Math.max(0, sessionExpiresAt.getTime() - Date.now()),
    });
  }

  private setLoginChoiceCookie(
    response: Response,
    request: RequestMetadata,
    value: string,
  ): void {
    response.cookie(LOGIN_CHOICE_COOKIE, value, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax',
      path: LOGIN_CHOICE_COOKIE_PATH,
      maxAge: 5 * 60 * 1000,
    });
  }

  private clearLoginChoiceCookie(response: Response): void {
    response.clearCookie(LOGIN_CHOICE_COOKIE, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax',
      path: LOGIN_CHOICE_COOKIE_PATH,
    });
  }

  private clearCookies(response: Response): void {
    const shared = {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax' as const,
    };
    response.clearCookie(ACCESS_COOKIE, { ...shared, path: '/' });
    response.clearCookie(REFRESH_COOKIE, {
      ...shared,
      path: REFRESH_COOKIE_PATH,
    });
  }

  private async recordLoginAttempt(
    userId: string | null,
    identifierHash: string,
    authInterface: AuthInterface,
    succeeded: boolean,
    ipAddress: string | undefined,
    passwordChangedAt: Date | null,
  ): Promise<void> {
    const lockKey = userId ? `user:${userId}` : `identifier:${identifierHash}`;
    const advisoryLockId = BigInt(
      `0x${createHash('sha256').update(lockKey).digest('hex').slice(0, 15)}`,
    );
    const recordAttempt = async (
      tx: Prisma.TransactionClient,
      includeLockAudit: boolean,
    ) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(${advisoryLockId}) IS NULL`;
      if (
        await this.getActiveLoginLock(
          tx,
          userId,
          identifierHash,
          passwordChangedAt,
        )
      ) {
        return { rejected: true, lockout: null };
      }

      await tx.loginAttempt.create({
        data: {
          userId,
          identifierHash,
          interface: authInterface,
          succeeded,
          ipAddress,
        },
      });

      const lockout = succeeded
        ? null
        : await this.getActiveLoginLock(
            tx,
            userId,
            identifierHash,
            passwordChangedAt,
          );
      if (lockout && userId && includeLockAudit) {
        try {
          await this.audit.record(
            {
              userId,
              roleAtTime: null,
              hospitalId: null,
              sessionId: null,
              action: AuditAction.LOGIN_FAILED,
              itemType: AuditItemType.AUTHENTICATION,
              changes: { locked: true },
              interface: authInterface,
              device: null,
              ipAddress: ipAddress ?? null,
            },
            tx,
          );
        } catch {
          throw new LoginLockoutAuditWriteError();
        }
      }
      return { rejected: false, lockout: userId ? lockout : null };
    };

    let result: Awaited<ReturnType<typeof recordAttempt>>;
    try {
      result = await this.prisma.$transaction((tx) => recordAttempt(tx, true));
    } catch (error) {
      if (!(error instanceof LoginLockoutAuditWriteError)) throw error;

      this.logger.error(
        'Failed to write login lockout audit entry; preserving the failed login attempt.',
      );
      result = await this.prisma.$transaction((tx) => recordAttempt(tx, false));
    }

    if (result.rejected) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
    const lockout = result.lockout;
    if (lockout && userId) {
      const addresses = await this.prisma.userEmailAddress.findMany({
        where: { userId, isUserActive: true },
        select: { email: true },
      });
      for (const { email } of addresses) {
        try {
          await this.email.sendLoginLockoutNotice({
            email,
            lockedAt: lockout.lockedAt,
            unlocksAt: lockout.unlocksAt,
            ipAddress: ipAddress ?? null,
          });
        } catch {
          this.logger.error('Failed to send login lockout notification email.');
        }
      }
    }
  }

  private async assertNotLocked(
    userId: string | null,
    identifierHash: string,
    passwordChangedAt: Date | null,
  ): Promise<void> {
    if (
      await this.getActiveLoginLock(
        this.prisma,
        userId,
        identifierHash,
        passwordChangedAt,
      )
    ) {
      throw new UnauthorizedException(GENERIC_LOGIN_ERROR);
    }
  }

  private async getActiveLoginLock(
    client: LoginAttemptClient,
    userId: string | null,
    identifierHash: string,
    passwordChangedAt: Date | null,
  ): Promise<LoginLockout | null> {
    const account = userId ? { userId } : { userId: null, identifierHash };
    const latestSuccess = await client.loginAttempt.findFirst({
      where: { ...account, succeeded: true },
      orderBy: { attemptedAt: 'desc' },
      select: { attemptedAt: true },
    });
    const now = new Date();
    const failures = await client.loginAttempt.findMany({
      // A password reset clears old failures without deleting login history.
      // The newest successful login or password change starts the next window.
      where: {
        ...account,
        succeeded: false,
        attemptedAt: {
          gte: new Date(now.getTime() - LOCKOUT_LOOKBACK_MS),
          ...(latestSuccess?.attemptedAt || passwordChangedAt
            ? {
                gt: new Date(
                  Math.max(
                    latestSuccess?.attemptedAt.getTime() ?? 0,
                    passwordChangedAt?.getTime() ?? 0,
                  ),
                ),
              }
            : {}),
        },
      },
      orderBy: { attemptedAt: 'desc' },
      take: 5,
      select: { attemptedAt: true },
    });
    if (failures.length < 5) return null;

    const lockedAt = failures[0].attemptedAt;
    const oldestCountedFailure = failures[4].attemptedAt;
    if (
      lockedAt.getTime() - oldestCountedFailure.getTime() >
      LOCKOUT_WINDOW_MS
    ) {
      return null;
    }

    const unlocksAt = new Date(lockedAt.getTime() + LOCKOUT_WINDOW_MS);
    return unlocksAt > now ? { lockedAt, unlocksAt } : null;
  }

  private async emitLoginEvent(
    outcome: 'succeeded' | 'failed',
    payload: {
      userId: string | null;
      authInterface: AuthInterface;
      hospitalId: string | null;
      role: AuthRole | null;
      sessionId?: string;
      ip: string | undefined;
      device: string | null;
    },
    request: RequestMetadata,
    identifierHash?: string,
  ): Promise<void> {
    const requestMetadata = getRequestMetadata(request);
    const event = {
      userId: payload.userId,
      roleAtTime: payload.role,
      hospitalId: payload.hospitalId,
      sessionId: payload.sessionId ?? null,
      interface: payload.authInterface,
      ipAddress: requestMetadata.ip ?? payload.ip ?? null,
      device: requestMetadata.device ?? payload.device,
      ...(outcome === 'failed' && identifierHash ? { identifierHash } : {}),
    };
    try {
      await this.events.emitAsync(`auth.login.${outcome}`, event);
    } catch (error) {
      if (outcome !== 'failed') throw error;
      this.logger.error('Failed to write failed-login audit event.');
    }
  }

  private createTrustedAuditContext(
    userId: string,
    authInterface: AuthInterface,
    hospitalId: string,
    role: AuthRole,
    sessionId: string,
    request: RequestMetadata,
  ) {
    const metadata = getRequestMetadata(request);
    return {
      userId,
      roleAtTime: role,
      hospitalId,
      sessionId,
      interface: authInterface,
      ipAddress: metadata.ip ?? null,
      device: metadata.device,
    };
  }

  private async revokeSession(
    sessionId: string,
    reason: string,
  ): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function startingRole(
  roles: AuthRole[],
  authInterface: AuthInterface,
): AuthRole {
  // FR-AUTH-06: prefer doctor when both clinical roles are active at this hospital.
  if (authInterface === 'hospital_admin_web') return 'hospital_admin';
  return roles.includes('doctor') ? 'doctor' : 'hospital_staff';
}

function parseTtlSeconds(ttl: string): number {
  const match = /^([1-9]\d*)(s|m|h)$/.exec(ttl);
  if (!match) throw new Error('Invalid JWT_ACCESS_TTL');
  const multiplier = { s: 1, m: 60, h: 3600 }[match[2] as 's' | 'm' | 'h'];
  return Number(match[1]) * multiplier;
}

function getRequestMetadata(request: RequestMetadata) {
  const userAgent = request.headers['user-agent'];
  return {
    ip: request.ip,
    device: Array.isArray(userAgent)
      ? userAgent.join(', ').slice(0, 255)
      : (userAgent?.slice(0, 255) ?? null),
  };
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

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function hashesMatch(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left, 'hex');
  const rightBytes = Buffer.from(right, 'hex');
  return (
    leftBytes.length === rightBytes.length &&
    timingSafeEqual(leftBytes, rightBytes)
  );
}

function advisoryLockId(value: string): bigint {
  return BigInt(
    `0x${createHash('sha256').update(value).digest('hex').slice(0, 15)}`,
  );
}
