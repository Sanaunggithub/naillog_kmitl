import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EmailService } from '../email/email.service';
import { PrismaService } from '../prisma/prisma.service';

export const NOTIFICATION_TYPES = [
  'role_added',
  'role_removed',
  'profile_changed',
  'account_disabled',
  'account_enabled',
  'note_edited',
  'note_deleted',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
type NotificationPayload = Prisma.InputJsonObject;
type NotificationTransaction = Prisma.TransactionClient;

type PendingNotificationEmail = {
  notificationId: string;
  email: string;
  subject: string;
  body: string;
};

type NotificationEvent = {
  userId: string;
  hospitalId: string | null;
  type: NotificationType;
  payload: Record<string, string | string[]>;
  alwaysInApp?: boolean;
};

const PROFILE_FIELD_NAMES = new Set([
  'firstName',
  'lastName',
  'title',
  'gender',
  'phoneNumber',
  'identityDocumentType',
  'identityDocumentNumber',
  'medicalLicenseNumber',
  'emailAtThisHospital',
]);

const HOSPITAL_ROLES = new Set(['hospital_admin', 'hospital_staff', 'doctor']);

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
  ) {}

  async roleChanged(
    tx: NotificationTransaction,
    input: {
      userId: string;
      hospitalId: string;
      role: string;
      action: 'added' | 'removed';
      actorId: string;
      actorRole: string;
    },
  ) {
    const [hospital, actor] = await Promise.all([
      tx.hospital.findUnique({
        where: { id: input.hospitalId },
        select: { nameEn: true },
      }),
      tx.user.findUnique({
        where: { id: input.actorId },
        select: { title: true, firstName: true, lastName: true },
      }),
    ]);
    if (!hospital || !actor) {
      throw new NotFoundException('Notification actor or hospital not found');
    }
    const actorName = [actor.title, actor.firstName, actor.lastName]
      .filter(Boolean)
      .join(' ');
    return this.create(tx, {
      userId: input.userId,
      hospitalId: input.hospitalId,
      type: input.action === 'added' ? 'role_added' : 'role_removed',
      payload: {
        hospitalName: hospital.nameEn,
        role: input.role,
        actorName,
        actorRole: input.actorRole,
      },
      alwaysInApp: input.action === 'removed',
    });
  }

  async profileChanged(
    tx: NotificationTransaction,
    input: {
      userId: string;
      hospitalId: string;
      fields: string[];
    },
  ) {
    const fields = [...new Set(input.fields)].filter((field) =>
      PROFILE_FIELD_NAMES.has(field),
    );
    if (!fields.length) return null;
    return this.create(tx, {
      userId: input.userId,
      hospitalId: input.hospitalId,
      type: 'profile_changed',
      payload: { fields },
    });
  }

  async accountStatusChanged(
    tx: NotificationTransaction,
    input: { userId: string; disabled: boolean },
  ) {
    return this.create(tx, {
      userId: input.userId,
      hospitalId: null,
      type: input.disabled ? 'account_disabled' : 'account_enabled',
      payload: {},
      alwaysInApp: input.disabled,
    });
  }

  async noteChanged(
    tx: NotificationTransaction,
    input: {
      userId: string;
      hospitalId: string;
      actorId: string;
      type: 'note_edited' | 'note_deleted';
    },
  ) {
    const actor = await tx.user.findUnique({
      where: { id: input.actorId },
      select: { title: true, firstName: true, lastName: true },
    });
    if (!actor) throw new NotFoundException('Notification actor not found');
    return this.create(tx, {
      userId: input.userId,
      hospitalId: input.hospitalId,
      type: input.type,
      payload: {
        actorName: [actor.title, actor.firstName, actor.lastName]
          .filter(Boolean)
          .join(' '),
      },
    });
  }

  async deliver(pending: PendingNotificationEmail | null): Promise<void> {
    if (!pending) return;
    try {
      await this.email.sendNotification({
        email: pending.email,
        subject: pending.subject,
        body: pending.body,
      });
    } catch {
      this.logger.warn('Notification email delivery failed');
      return;
    }

    try {
      await this.prisma.userNotification.update({
        where: { id: pending.notificationId },
        data: { emailedAt: new Date() },
      });
    } catch {
      this.logger.warn('Notification email status update failed');
    }
  }

  async deliverMany(
    pending: Array<PendingNotificationEmail | null>,
  ): Promise<void> {
    await Promise.all(pending.map((item) => this.deliver(item)));
  }

  async list(userId: string, query: Record<string, string>) {
    const limit = parseLimit(query.limit);
    const unread = parseUnread(query.unread);
    const cursor = query.cursor || undefined;
    if (cursor && !isUuid(cursor)) {
      throw new BadRequestException('Invalid cursor');
    }

    const rows = await this.prisma.userNotification.findMany({
      where: {
        userId,
        ...(unread === undefined
          ? {}
          : { readAt: unread ? null : { not: null } }),
        NOT: {
          payload: { path: ['inAppEnabled'], equals: false },
        },
      },
      include: { hospital: { select: { nameEn: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    return {
      items: page.map((row) => {
        const payload = publicPayload(row.type, row.payload);
        const content = notificationContent(row.type, payload);
        return {
          id: row.id,
          type: row.type,
          title: content.title,
          body: content.body,
          payload,
          hospitalName: row.hospital?.nameEn ?? null,
          createdAt: row.createdAt,
          readAt: row.readAt,
        };
      }),
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async unreadCount(userId: string) {
    const count = await this.prisma.userNotification.count({
      where: {
        userId,
        readAt: null,
        NOT: {
          payload: { path: ['inAppEnabled'], equals: false },
        },
      },
    });
    return { count };
  }

  async markRead(userId: string, id: string) {
    const notification = await this.prisma.userNotification.findFirst({
      where: {
        id,
        userId,
        NOT: {
          payload: { path: ['inAppEnabled'], equals: false },
        },
      },
      select: { id: true, readAt: true },
    });
    if (!notification) throw new NotFoundException();
    const readAt = notification.readAt ?? new Date();
    if (!notification.readAt) {
      await this.prisma.userNotification.update({
        where: { id: notification.id },
        data: { readAt },
      });
    }
    return { id: notification.id, readAt };
  }

  async readAll(userId: string) {
    const result = await this.prisma.userNotification.updateMany({
      where: {
        userId,
        readAt: null,
        NOT: {
          payload: { path: ['inAppEnabled'], equals: false },
        },
      },
      data: { readAt: new Date() },
    });
    return { updatedCount: result.count };
  }

  private async create(
    tx: NotificationTransaction,
    event: NotificationEvent,
  ): Promise<PendingNotificationEmail | null> {
    const preferences = event.hospitalId
      ? [
          await tx.userHospitalPreference.findUnique({
            where: {
              userId_hospitalId: {
                userId: event.userId,
                hospitalId: event.hospitalId,
              },
            },
            select: { notificationSettings: true },
          }),
        ]
      : await tx.userHospitalPreference.findMany({
          where: { userId: event.userId },
          select: { notificationSettings: true },
        });
    const inAppEnabled =
      event.alwaysInApp === true ||
      channelEnabled(preferences, event.type, 'inApp');
    const emailEnabled = channelEnabled(preferences, event.type, 'email');
    if (!inAppEnabled && !emailEnabled) return null;

    const payload: NotificationPayload = {
      ...event.payload,
      inAppEnabled,
    };
    const notification = await tx.userNotification.create({
      data: {
        userId: event.userId,
        hospitalId: event.hospitalId,
        type: event.type,
        payload,
      },
      select: { id: true },
    });
    if (!emailEnabled) return null;

    const email = await this.recipientEmail(tx, event.userId, event.hospitalId);
    if (!email) {
      this.logger.warn(
        'Notification email skipped: recipient address unavailable',
      );
      return null;
    }
    const content = notificationContent(event.type, event.payload);
    return {
      notificationId: notification.id,
      email,
      subject: content.title,
      body: content.body,
    };
  }

  private async recipientEmail(
    tx: NotificationTransaction,
    userId: string,
    hospitalId: string | null,
  ) {
    if (hospitalId) {
      const membership = await tx.hospitalMembership.findUnique({
        where: { userId_hospitalId: { userId, hospitalId } },
        select: { email: { select: { email: true } } },
      });
      return membership?.email.email ?? null;
    }
    const email = await tx.userEmailAddress.findFirst({
      where: { userId, isUserActive: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { email: true },
    });
    return email?.email ?? null;
  }
}

function channelEnabled(
  preferences: Array<{ notificationSettings: Prisma.JsonValue } | null>,
  type: NotificationType,
  channel: 'inApp' | 'email',
) {
  if (!preferences.length) return true;
  return preferences.some((preference) => {
    const settings = asRecord(preference?.notificationSettings);
    const typeSettings = asRecord(settings?.[type]);
    return typeSettings?.[channel] !== false;
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function publicPayload(
  type: string,
  value: Prisma.JsonValue,
): Record<string, unknown> {
  const record = asRecord(value) ?? {};
  switch (type) {
    case 'role_added':
    case 'role_removed':
      return {
        hospitalName: safeText(record.hospitalName),
        role:
          typeof record.role === 'string' && HOSPITAL_ROLES.has(record.role)
            ? record.role
            : '',
        actorName: safeText(record.actorName),
        actorRole: safeText(record.actorRole),
      };
    case 'profile_changed':
      return {
        fields: Array.isArray(record.fields)
          ? record.fields.filter(
              (field): field is string =>
                typeof field === 'string' && PROFILE_FIELD_NAMES.has(field),
            )
          : [],
      };
    case 'note_edited':
    case 'note_deleted':
      return { actorName: safeText(record.actorName) };
    default:
      return {};
  }
}

export function notificationContent(type: string, payload: unknown) {
  const data = asRecord(payload) ?? {};
  switch (type) {
    case 'role_added':
    case 'role_removed': {
      const role =
        typeof data.role === 'string' && HOSPITAL_ROLES.has(data.role)
          ? data.role.replaceAll('_', ' ')
          : 'hospital';
      const hospitalName = safeText(data.hospitalName);
      const actorName = safeText(data.actorName);
      const actorRole = safeText(data.actorRole);
      const verb = type === 'role_added' ? 'added' : 'removed';
      return {
        title:
          type === 'role_added'
            ? 'Hospital role added'
            : 'Hospital role removed',
        body: `Your ${role} role at ${hospitalName} was ${verb} by ${actorName} (${actorRole}).`,
      };
    }
    case 'profile_changed': {
      const fields = Array.isArray(data.fields)
        ? data.fields.filter(
            (field): field is string =>
              typeof field === 'string' && PROFILE_FIELD_NAMES.has(field),
          )
        : [];
      return {
        title: 'Profile updated',
        body: `An administrator changed these fields: ${fields.join(', ')}.`,
      };
    }
    case 'account_disabled':
      return {
        title: 'Account disabled',
        body: 'Your account was disabled by a system administrator.',
      };
    case 'account_enabled':
      return {
        title: 'Account re-enabled',
        body: 'Your account was re-enabled by a system administrator.',
      };
    case 'note_edited':
      return {
        title: 'Note edited',
        body: `a note you wrote was edited by ${safeText(data.actorName)}`,
      };
    case 'note_deleted':
      return {
        title: 'Note deleted',
        body: `a note you wrote was deleted by ${safeText(data.actorName)}`,
      };
    default:
      return { title: 'Notification', body: 'You have a new notification.' };
  }
}

function safeText(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function parseLimit(value: string | undefined) {
  if (value === undefined || value === '') return 20;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new BadRequestException('limit must be an integer from 1 to 100');
  }
  return limit;
}

function parseUnread(value: string | undefined): boolean | undefined {
  if (value === undefined || value === '') return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new BadRequestException('unread must be true or false');
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}
