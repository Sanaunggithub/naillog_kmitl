type Environment = Record<string, string | undefined>;

export function productionRules(environment: Environment): {
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (environment.NODE_ENV !== 'production') return { errors, warnings };

  if (environment.COOKIE_SECURE?.toLowerCase() !== 'true') {
    errors.push('COOKIE_SECURE must be true');
  }
  const keys = new Set([
    'JWT_SECRET',
    'NATIONAL_ID_HASH_KEY',
    ...Object.keys(environment).filter((name) => /ENCRYPTION_KEY$/i.test(name)),
  ]);
  for (const name of keys) {
    const value = environment[name] ?? '';
    if (value.length < 32 || /replace|change|example/i.test(value)) {
      errors.push(
        `${name} must be at least 32 characters and not a placeholder`,
      );
    }
  }
  try {
    const database = new URL(environment.DATABASE_URL ?? '');
    if (
      !database.password ||
      decodeURIComponent(database.password) === 'naillog'
    ) {
      errors.push('DATABASE_URL must contain a non-default database password');
    }
  } catch {
    errors.push(
      'DATABASE_URL must be a valid URL with a non-default database password',
    );
  }
  for (const name of ['MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY']) {
    if (environment[name] === 'minioadmin') {
      errors.push(`${name} must not use the default MinIO credential`);
    }
  }
  for (const name of [
    'FRONTEND_URL',
    'ADMIN_WEB_URL',
    'MINIO_PUBLIC_ENDPOINT',
  ]) {
    try {
      const url = new URL(environment[name] ?? '');
      const hostname = url.hostname.toLowerCase();
      if (
        url.protocol !== 'https:' ||
        hostname === 'localhost' ||
        hostname.endsWith('.localhost') ||
        hostname === '127.0.0.1' ||
        hostname === '[::1]'
      ) {
        throw new Error();
      }
    } catch {
      errors.push(
        `${name} must be an HTTPS URL that does not point to localhost`,
      );
    }
  }
  if ((environment.MAIL_TRANSPORT ?? 'smtp').toLowerCase() !== 'smtp') {
    errors.push('MAIL_TRANSPORT must be smtp');
  }
  if (
    ['mailpit', 'localhost'].includes(
      (environment.SMTP_HOST ?? 'localhost').trim().toLowerCase(),
    )
  ) {
    errors.push('SMTP_HOST must not be mailpit or localhost');
  }
  if (
    (environment.MAIL_TRANSPORT ?? 'smtp').toLowerCase() === 'smtp' &&
    environment.ALLOW_UNAUTHENTICATED_SMTP?.toLowerCase() !== 'true'
  ) {
    for (const name of ['SMTP_USER', 'SMTP_PASSWORD']) {
      if (!environment[name]?.trim()) {
        errors.push(
          `${name} is required for production SMTP unless ALLOW_UNAUTHENTICATED_SMTP=true`,
        );
      }
    }
  }
  if (
    environment.SWAGGER_ENABLED === 'true' &&
    environment.ALLOW_SWAGGER_IN_PRODUCTION !== 'true'
  ) {
    errors.push('SWAGGER_ENABLED requires ALLOW_SWAGGER_IN_PRODUCTION=true');
  }
  const configuredBackupEnabled = environment.BACKUP_ENABLED?.trim();
  if (
    configuredBackupEnabled &&
    configuredBackupEnabled.toLowerCase() !== 'true'
  ) {
    warnings.push('BACKUP_ENABLED is not true; scheduled backups are disabled');
  }
  warnings.push(
    'Backup encryption is not configured; backups contain unencrypted sensitive data',
  );
  return { errors, warnings };
}
