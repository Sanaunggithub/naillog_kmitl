import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import { EmailService } from './email.service';

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: jest.fn(),
  },
}));

describe('EmailService SMTP transport', () => {
  const createTransport = jest.mocked(nodemailer.createTransport);
  const sendMail = jest.fn();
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
