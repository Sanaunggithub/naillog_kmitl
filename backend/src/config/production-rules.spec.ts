import { productionRules } from './production-rules';
import { validateEnvironment } from './validate-environment';

const validProductionEnvironment: Record<string, string> = {
  NODE_ENV: 'production',
  COOKIE_SECURE: 'true',
  JWT_SECRET: 'jwt-secret-that-is-long-enough-and-not-a-placeholder',
  NATIONAL_ID_HASH_KEY: 'identity-hash-key-that-is-long-enough-for-production',
  DATABASE_URL: 'postgresql://app:another-strong-db-password@db:5432/naillog',
  MINIO_ENDPOINT: 'http://minio:9000',
  MINIO_ACCESS_KEY: 'production-storage-access',
  MINIO_SECRET_KEY: 'production-storage-secret',
  MINIO_BUCKET: 'naillog',
  FRONTEND_URL: 'https://app.example.org',
  ADMIN_WEB_URL: 'https://admin.example.org',
  MINIO_PUBLIC_ENDPOINT: 'https://photos.example.org',
  MAIL_TRANSPORT: 'smtp',
  SMTP_HOST: 'smtp.example.org',
  SMTP_USER: 'smtp-user',
  SMTP_PASSWORD: 'smtp-password',
  SWAGGER_ENABLED: 'false',
  BACKUP_ENABLED: 'true',
};

describe('production configuration rules', () => {
  it('collects default production failures without exposing secret values', () => {
    const secret = 'never-print-this-secret';
    const environment = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://naillog:naillog@localhost:5432/naillog',
      JWT_SECRET: `replace-${secret}`,
      NATIONAL_ID_HASH_KEY: `change-${secret}`,
      COOKIE_SECURE: 'false',
      MINIO_ACCESS_KEY: 'minioadmin',
      MINIO_SECRET_KEY: 'minioadmin',
      MINIO_PUBLIC_ENDPOINT: 'http://localhost:9000',
      FRONTEND_URL: 'http://localhost:3000',
      ADMIN_WEB_URL: 'http://localhost:3000/admin',
      MAIL_TRANSPORT: 'console',
      SMTP_HOST: 'mailpit',
      SWAGGER_ENABLED: 'true',
      ALLOW_SWAGGER_IN_PRODUCTION: 'false',
      BACKUP_ENABLED: 'false',
      MINIO_ENDPOINT: 'http://localhost:9000',
      MINIO_BUCKET: 'naillog',
    };
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
    let message = '';
    try {
      validateEnvironment(environment);
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    for (const name of [
      'COOKIE_SECURE',
      'JWT_SECRET',
      'NATIONAL_ID_HASH_KEY',
      'DATABASE_URL',
      'MINIO_ACCESS_KEY',
      'MINIO_SECRET_KEY',
      'FRONTEND_URL',
      'ADMIN_WEB_URL',
      'MINIO_PUBLIC_ENDPOINT',
      'MAIL_TRANSPORT',
      'SMTP_HOST',
      'SWAGGER_ENABLED',
    ]) {
      expect(message).toContain(name);
    }
    expect(message).toContain('Invalid production configuration');
    expect(message).not.toContain(secret);
    expect(message).not.toContain(environment.JWT_SECRET);
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('BACKUP_ENABLED'),
    );
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('Backup encryption'),
    );
    warning.mockRestore();
  });

  it('passes a valid production configuration and reports unsupported backup encryption', () => {
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { errors, warnings } = productionRules(validProductionEnvironment);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      expect.stringContaining('Backup encryption is not configured'),
    ]);
    expect(() => validateEnvironment(validProductionEnvironment)).not.toThrow();
    warning.mockRestore();
  });

  it('requires named SMTP credentials unless unauthenticated SMTP is explicitly allowed', () => {
    const result = productionRules({
      ...validProductionEnvironment,
      SMTP_USER: '',
      SMTP_PASSWORD: '',
    });
    expect(result.errors).toContain(
      'SMTP_USER is required for production SMTP unless ALLOW_UNAUTHENTICATED_SMTP=true',
    );
    expect(result.errors).toContain(
      'SMTP_PASSWORD is required for production SMTP unless ALLOW_UNAUTHENTICATED_SMTP=true',
    );
    expect(result.errors.join('\n')).not.toContain('smtp-password');

    expect(
      productionRules({
        ...validProductionEnvironment,
        SMTP_USER: '',
        SMTP_PASSWORD: '',
        ALLOW_UNAUTHENTICATED_SMTP: 'true',
      }).errors,
    ).toEqual([]);
  });

  it('requires explicit production Swagger approval and validates configured encryption keys', () => {
    const disallowed = productionRules({
      ...validProductionEnvironment,
      SWAGGER_ENABLED: 'true',
      IDENTITY_ENCRYPTION_KEY: 'short',
    });
    expect(disallowed.errors).toContain(
      'SWAGGER_ENABLED requires ALLOW_SWAGGER_IN_PRODUCTION=true',
    );
    expect(disallowed.errors).toContain(
      'IDENTITY_ENCRYPTION_KEY must be at least 32 characters and not a placeholder',
    );

    const allowed = productionRules({
      ...validProductionEnvironment,
      SWAGGER_ENABLED: 'true',
      ALLOW_SWAGGER_IN_PRODUCTION: 'true',
    });
    expect(allowed.errors).toEqual([]);
  });

  it('does nothing outside production', () => {
    for (const NODE_ENV of ['development', 'test', undefined]) {
      expect(
        productionRules({
          NODE_ENV,
          COOKIE_SECURE: 'false',
          JWT_SECRET: 'short',
          DATABASE_URL: 'postgresql://naillog:naillog@localhost/db',
          SWAGGER_ENABLED: 'true',
          BACKUP_ENABLED: 'false',
        }),
      ).toEqual({ errors: [], warnings: [] });
    }
  });
});
