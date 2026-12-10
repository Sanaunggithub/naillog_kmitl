import { validateEnvironment } from './validate-environment';

const validEnvironment = {
  DATABASE_URL: 'postgresql://localhost/naillog',
  FRONTEND_URL: 'http://localhost:3000',
  JWT_SECRET: 'test-jwt-secret-that-is-at-least-thirty-two-characters',
  NATIONAL_ID_HASH_KEY:
    'test-identity-hash-key-that-is-at-least-thirty-two-characters',
  COOKIE_SECURE: 'false',
  MINIO_ENDPOINT: 'http://localhost:9000',
  MINIO_ACCESS_KEY: 'test',
  MINIO_SECRET_KEY: 'test',
  MINIO_BUCKET: 'naillog',
};

describe('Email transport configuration', () => {
  it('allows console transport only in development', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        NODE_ENV: 'development',
        MAIL_TRANSPORT: 'console',
      }).MAIL_TRANSPORT,
    ).toBe('console');

    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        COOKIE_SECURE: 'true',
        NODE_ENV: 'production',
        MAIL_TRANSPORT: 'console',
      }),
    ).toThrow('MAIL_TRANSPORT=console is only allowed in development');
  });

  it('defaults to SMTP with local development connection settings', () => {
    expect(validateEnvironment(validEnvironment)).toMatchObject({
      MAIL_TRANSPORT: 'smtp',
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
      SMTP_SECURE: 'false',
      SMTP_REQUIRE_TLS: 'false',
      MAIL_FROM: 'Naillog <no-reply@naillog.local>',
      ADMIN_WEB_URL: 'http://localhost:3000/admin',
      MINIO_PUBLIC_ENDPOINT: 'http://localhost:9000',
    });
  });

  it('requires an SMTP password when a username is configured', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        SMTP_USER: 'mailpit-user',
      }),
    ).toThrow('SMTP_PASSWORD must be set when SMTP_USER is set');
  });

  it('defaults STARTTLS to required in production and accepts explicit TLS settings', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        NODE_ENV: 'production',
        COOKIE_SECURE: 'true',
        DATABASE_URL: 'postgresql://app:production-password@db/naillog',
        JWT_SECRET: 'jwt-secret-that-is-long-enough-and-not-a-placeholder',
        NATIONAL_ID_HASH_KEY:
          'identity-hash-key-that-is-long-enough-for-production',
        MINIO_ACCESS_KEY: 'production-storage-access',
        MINIO_SECRET_KEY: 'production-storage-secret',
        FRONTEND_URL: 'https://app.example.org',
        ADMIN_WEB_URL: 'https://admin.example.org',
        MINIO_PUBLIC_ENDPOINT: 'https://files.example.org',
        SMTP_HOST: 'smtp.example.org',
        SMTP_USER: 'smtp-user',
        SMTP_PASSWORD: 'smtp-password',
        SMTP_REQUIRE_TLS: '',
      }),
    ).toMatchObject({
      SMTP_SECURE: 'false',
      SMTP_REQUIRE_TLS: 'true',
    });

    expect(
      validateEnvironment({
        ...validEnvironment,
        SMTP_SECURE: 'true',
        SMTP_REQUIRE_TLS: 'false',
      }),
    ).toMatchObject({
      SMTP_SECURE: 'true',
      SMTP_REQUIRE_TLS: 'false',
    });
  });

  it('accepts a configured public MinIO endpoint and rejects invalid URLs', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        MINIO_PUBLIC_ENDPOINT: 'https://storage.example.test:9443',
      }).MINIO_PUBLIC_ENDPOINT,
    ).toBe('https://storage.example.test:9443');

    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        MINIO_PUBLIC_ENDPOINT: 'minio:9000',
      }),
    ).toThrow('MINIO_PUBLIC_ENDPOINT must be an absolute HTTP(S) URL');
  });

  it('accepts a configured absolute hospital admin web URL', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        ADMIN_WEB_URL: 'https://admin.example.test/admin',
      }).ADMIN_WEB_URL,
    ).toBe('https://admin.example.test/admin');
  });
});
