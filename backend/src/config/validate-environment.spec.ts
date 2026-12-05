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
      MAIL_FROM: 'Naillog <no-reply@naillog.local>',
      ADMIN_WEB_URL: 'http://localhost:3000/admin',
      MINIO_PUBLIC_ENDPOINT: 'http://localhost:9000',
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
