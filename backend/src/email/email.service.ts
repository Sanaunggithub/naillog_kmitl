import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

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

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transport: 'smtp' | 'console';
  private readonly transporter: Transporter | null;
  private readonly mailFrom: string;

  constructor(config: ConfigService) {
    this.transport = config.getOrThrow<'smtp' | 'console'>('MAIL_TRANSPORT');
    this.mailFrom = config.getOrThrow<string>('MAIL_FROM');
    this.transporter =
      this.transport === 'smtp'
        ? nodemailer.createTransport({
            host: config.getOrThrow<string>('SMTP_HOST'),
            port: Number(config.getOrThrow<string>('SMTP_PORT')),
            secure: false,
          })
        : null;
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
    await this.transporter.sendMail({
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
    await this.transporter.sendMail({
      from: this.mailFrom,
      to: input.email,
      subject: 'Naillog account temporarily locked',
      text,
    });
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
