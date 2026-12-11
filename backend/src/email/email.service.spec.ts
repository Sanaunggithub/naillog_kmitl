import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type SendMailOptions, type Transporter } from 'nodemailer';
import { EmailService } from './email.service';

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: jest.fn(),
  },
}));

describe('EmailService SMTP transport', () => {
  const createTransport = jest.mocked(nodemailer.createTransport);
  const sendMail = jest.fn<Promise<unknown>, [SendMailOptions]>();
  const transporter = { sendMail } as unknown as Transporter;

  beforeEach(() => {
    jest.clearAllMocks();
    createTransport.mockReturnValue(transporter);
    sendMail.mockResolvedValue({});
  });

  function makeConfig(overrides: Record<string, string> = {}): ConfigService {
    return new ConfigService({
      MAIL_TRANSPORT: 'smtp',
      MAIL_FROM: 'Naillog <no-reply@example.com>',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      NODE_ENV: 'development',
      ...overrides,
    });
  }

  it('passes SMTP authentication and configured TLS options to Nodemailer', () => {
    new EmailService(
      makeConfig({
        SMTP_USER: 'smtp-user',
        SMTP_PASSWORD: 'smtp-password',
        SMTP_SECURE: 'true',
        SMTP_REQUIRE_TLS: 'false',
      }),
    );

    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 587,
      secure: true,
      requireTLS: false,
      auth: { user: 'smtp-user', pass: 'smtp-password' },
    });
  });

  it('does not configure authentication when SMTP_USER is absent', () => {
    new EmailService(
      makeConfig({
        SMTP_PASSWORD: 'ignored-without-a-user',
        SMTP_REQUIRE_TLS: 'true',
      }),
    );

    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      requireTLS: true,
    });
  });

  it('does not log SMTP credentials or expose passwords in delivery errors', async () => {
    const password = 'private-smtp-password';
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => {});
    const errorLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    sendMail.mockRejectedValue(
      new Error(`Authentication failed for ${password}`),
    );
    const service = new EmailService(
      makeConfig({
        SMTP_USER: 'smtp-user',
        SMTP_PASSWORD: password,
      }),
    );

    let thrownMessage = '';
    try {
      await service.sendNotification({
        email: 'person@example.com',
        subject: 'Subject',
        body: 'Message',
      });
    } catch (error) {
      thrownMessage = error instanceof Error ? error.message : '';
    }
    expect(thrownMessage).toBe('SMTP email delivery failed');
    expect(thrownMessage).not.toContain(password);
    expect(log).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
    log.mockRestore();
    errorLog.mockRestore();
  });

  it('does not expose SMTP passwords in transport setup errors', () => {
    const password = 'private-setup-password';
    createTransport.mockImplementationOnce(() => {
      throw new Error(`Invalid SMTP configuration for ${password}`);
    });

    expect(
      () =>
        new EmailService(
          makeConfig({
            SMTP_USER: 'smtp-user',
            SMTP_PASSWORD: password,
          }),
        ),
    ).toThrow('SMTP transport initialization failed');
  });

  it('renders escaped invitation content and Bangkok expiry in text and HTML (BR-15, BR-16)', async () => {
    const service = new EmailService(makeConfig());
    await service.sendInvitation({
      email: 'person@example.com',
      invitationLink: 'https://example.com/accept?token=secret&source=mail',
      senderName: 'Dr <Alice> & Bob',
      hospitalName: 'Hospital <A> & Co',
      roles: ['doctor', 'hospital_staff', 'hospital_admin'],
      message: '<script>alert("x")</script>\nWelcome & enjoy',
      expiresAt: new Date('2026-12-18T08:17:00.000Z'),
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const options = sendMail.mock.calls[0][0] as {
      text: string;
      html: string;
    };
    expect(options.text).toContain(
      'Dr <Alice> & Bob invited you to join Hospital <A> & Co on Naillog',
    );
    expect(options.text).toContain('Doctor, Hospital staff, Hospital admin');
    expect(options.text).toContain(
      'Personal message:\n"<script>alert("x")</script>\nWelcome & enjoy"',
    );
    expect(options.text).toContain('18 Dec 2026, 15:17 (Bangkok time)');
    expect(options.text).toContain(
      'https://example.com/accept?token=secret&source=mail',
    );
    expect(options.html).toContain('Dr &lt;Alice&gt; &amp; Bob');
    expect(options.html).toContain('Hospital &lt;A&gt; &amp; Co on Naillog');
    expect(options.html).toContain(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;<br>Welcome &amp; enjoy',
    );
    expect(options.html).not.toContain('<script>');
    expect(options.html).toContain('Doctor, Hospital staff, Hospital admin');
    expect(options.html).toContain('18 Dec 2026, 15:17 (Bangkok time)');
    expect(options.html).toContain('Accept invitation</a>');
    expect(options.html).toContain('token=secret&amp;source=mail</a>');
    for (const part of [options.text, options.html]) {
      expect(part).toContain(
        'If you did not expect this invitation, ignore this email.',
      );
    }
  });

  it('renders system administrator invitations without inventing a hospital', async () => {
    await new EmailService(makeConfig()).sendInvitation({
      email: 'admin@example.com',
      invitationLink: 'https://example.com/accept?token=secret',
      senderName: 'Admin',
      hospitalName: null,
      roles: ['system_admin'],
      message: null,
      expiresAt: new Date('2026-12-18T08:17:00.000Z'),
    });
    const options = sendMail.mock.calls[0][0] as {
      text: string;
      html: string;
    };
    for (const part of [options.text, options.html]) {
      expect(part).toContain('Admin invited you to join Naillog');
      expect(part).toContain('Roles: System administrator');
      expect(part).not.toContain('Personal message:');
    }
  });

  it('does not log invitation tokens or expose them in SMTP errors', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => {});
    const errorLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const token = 'secret-invitation-token';
    sendMail.mockRejectedValue(new Error(`Delivery failed: ${token}`));
    await expect(
      new EmailService(makeConfig()).sendInvitation({
        email: 'person@example.com',
        invitationLink: `https://example.com/accept?token=${token}`,
        senderName: 'Admin',
        hospitalName: 'Hospital',
        roles: ['doctor'],
        message: null,
        expiresAt: new Date('2026-12-18T08:17:00.000Z'),
      }),
    ).rejects.toThrow('SMTP email delivery failed');
    expect(log).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
    log.mockRestore();
    errorLog.mockRestore();
  });

  it('keeps console transport free of SMTP setup', () => {
    new EmailService(
      makeConfig({
        MAIL_TRANSPORT: 'console',
        SMTP_USER: 'smtp-user',
        SMTP_PASSWORD: 'smtp-password',
      }),
    );

    expect(createTransport).not.toHaveBeenCalled();
  });
});
