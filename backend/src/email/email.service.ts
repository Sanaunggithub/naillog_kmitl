import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type SendMailOptions, type Transporter } from 'nodemailer';

export interface InvitationEmail {
  email: string;
  invitationLink: string;
  hospitalName: string | null;
  message: string | null;
  expiresAt: Date;
}

export interface LoginLockoutEmail {
  email: string;
  lockedAt: Date;
  unlocksAt: Date;
  ipAddress: string | null;
}

export interface EmailChangeConfirmationEmail {
  email: string;
  confirmationLink: string;
  expiresAt: Date;
}

export interface PasswordResetEmail {
  email: string;
  resetLink: string;
  expiresAt: Date;
}

export interface NotificationEmail {
  email: string;
  subject: string;
  body: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transport: 'smtp' | 'console';
  private readonly transporter: Transporter | null;
  private readonly mailFrom: string;

  constructor(config: ConfigService) {
    this.transport = config.getOrThrow<'smtp' | 'console'>('MAIL_TRANSPORT');
    this.mailFrom = config.getOrThrow<string>('MAIL_FROM');
    const smtpUser = config.get<string>('SMTP_USER')?.trim() || undefined;
    const smtpPassword = config.get<string>('SMTP_PASSWORD');
    const smtpSecure = config.get<string>('SMTP_SECURE') === 'true';
    const requireTls =
      config.get<string>('SMTP_REQUIRE_TLS')?.trim() ||
      (config.get<string>('NODE_ENV') === 'production' ? 'true' : 'false');

    if (this.transport === 'console') {
      this.transporter = null;
      return;
    }

    const options = {
      host: config.getOrThrow<string>('SMTP_HOST'),
      port: Number(config.getOrThrow<string>('SMTP_PORT')),
      secure: smtpSecure,
      requireTLS: requireTls.toLowerCase() === 'true',
      ...(smtpUser
        ? { auth: { user: smtpUser, pass: smtpPassword ?? '' } }
        : {}),
    };
    try {
      this.transporter = nodemailer.createTransport(options);
    } catch {
      throw new Error('SMTP transport initialization failed');
    }
  }

  async sendInvitation(input: InvitationEmail): Promise<void> {
    const subject = 'You are invited to Naillog';
    const text = [
      'You have been invited to join Naillog.',
      input.hospitalName ? `Hospital: ${input.hospitalName}` : '',
      input.message ? `Message: ${input.message}` : '',
      `Accept your invitation: ${input.invitationLink}`,
      `This link expires on ${input.expiresAt.toISOString()}.`,
    ]
      .filter(Boolean)
      .join('\n\n');
    const html = [
      '<p>You have been invited to join Naillog.</p>',
      input.hospitalName
        ? `<p>Hospital: ${escapeHtml(input.hospitalName)}</p>`
        : '',
      input.message ? `<p>${escapeHtml(input.message)}</p>` : '',
      `<p><a href="${escapeHtml(input.invitationLink)}">Accept your invitation</a></p>`,
      `<p>This link expires on ${input.expiresAt.toISOString()}.</p>`,
    ]
      .filter(Boolean)
      .join('\n');

    if (this.transport === 'console') {
      this.logger.log(
        `Invitation link for ${input.email}: ${input.invitationLink}`,
      );
      return;
    }

    if (!this.transporter)
      throw new Error('SMTP transporter is not configured');
    await this.sendMail({
      from: this.mailFrom,
      to: input.email,
      subject,
      text,
      html,
    });
  }

  async sendLoginLockoutNotice(input: LoginLockoutEmail): Promise<void> {
    const text = [
      'Your Naillog account has been temporarily locked after five unsuccessful sign-in attempts.',
      `Lock started: ${input.lockedAt.toISOString()}.`,
      `The account can be used again after: ${input.unlocksAt.toISOString()}.`,
      `IP address: ${input.ipAddress ?? 'unavailable'}.`,
      'If you do not recognize this activity, contact your hospital administrator.',
    ].join('\n\n');

    if (this.transport === 'console') {
      this.logger.log(`Login lockout notice for ${input.email}`);
      return;
    }

    if (!this.transporter)
      throw new Error('SMTP transporter is not configured');
    await this.sendMail({
      from: this.mailFrom,
      to: input.email,
      subject: 'Naillog account temporarily locked',
      text,
    });
  }

  async sendEmailChangeConfirmation(
    input: EmailChangeConfirmationEmail,
  ): Promise<void> {
    const text = [
      'Confirm your new Naillog hospital email address.',
      `Confirm the change: ${input.confirmationLink}`,
      `This link expires on ${input.expiresAt.toISOString()}.`,
      'If you did not request this change, you can ignore this message.',
    ].join('\n\n');

    if (this.transport === 'console') {
      this.logger.log(
        `Email change confirmation for ${input.email}: ${input.confirmationLink}`,
      );
      return;
    }

    if (!this.transporter)
      throw new Error('SMTP transporter is not configured');
    await this.sendMail({
      from: this.mailFrom,
      to: input.email,
      subject: 'Confirm your Naillog email change',
      text,
      html: [
        '<p>Confirm your new Naillog hospital email address.</p>',
        `<p><a href="${escapeHtml(input.confirmationLink)}">Confirm email change</a></p>`,
        `<p>This link expires on ${input.expiresAt.toISOString()}.</p>`,
        '<p>If you did not request this change, you can ignore this message.</p>',
      ].join('\n'),
    });
  }

  async sendPasswordReset(input: PasswordResetEmail): Promise<void> {
    const text = [
      'Reset your Naillog password.',
      `Reset your password: ${input.resetLink}`,
      `This link expires on ${input.expiresAt.toISOString()}.`,
      'If you did not request this change, you can ignore this message.',
    ].join('\n\n');

    if (this.transport === 'console') {
      this.logger.log(
        `Password reset link for ${input.email}: ${input.resetLink}`,
      );
      return;
    }

    if (!this.transporter)
      throw new Error('SMTP transporter is not configured');
    await this.sendMail({
      from: this.mailFrom,
      to: input.email,
      subject: 'Reset your Naillog password',
      text,
      html: [
        '<p>Reset your Naillog password.</p>',
        `<p><a href="${escapeHtml(input.resetLink)}">Reset your password</a></p>`,
        `<p>This link expires on ${input.expiresAt.toISOString()}.</p>`,
        '<p>If you did not request this change, you can ignore this message.</p>',
      ].join('\n'),
    });
  }

  async sendNotification(input: NotificationEmail): Promise<void> {
    if (this.transport === 'console') {
      this.logger.log('Notification email sent');
      return;
    }

    if (!this.transporter)
      throw new Error('SMTP transporter is not configured');
    await this.sendMail({
      from: this.mailFrom,
      to: input.email,
      subject: input.subject,
      text: input.body,
    });
  }

  private async sendMail(options: SendMailOptions): Promise<void> {
    if (!this.transporter) {
      throw new Error('SMTP transporter is not configured');
    }
    try {
      await this.transporter.sendMail(options);
    } catch {
      throw new Error('SMTP email delivery failed');
    }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}
