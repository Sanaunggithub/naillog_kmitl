import { isAbsolute } from 'node:path';
import { productionRules } from './production-rules';

type Environment = Record<string, string | undefined>;

export function validateEnvironment(environment: Environment): Environment {
  const production = environment.NODE_ENV === 'production';
  const result = productionRules({
    ...environment,
    ADMIN_WEB_URL: environment.ADMIN_WEB_URL ?? 'http://localhost:3000/admin',
    MINIO_PUBLIC_ENDPOINT:
      environment.MINIO_PUBLIC_ENDPOINT ?? 'http://localhost:9000',
  });
  const errors = [...result.errors];
  for (const warning of result.warnings) console.warn(`WARNING: ${warning}`);
  const fail = (message: string) => {
    if (!production) throw new Error(message);
    errors.push(message);
  };
  const integer = (
    value: string | undefined,
    fallback: number,
    name: string,
  ) => {
    try {
      return positiveInteger(value, fallback, name);
    } catch {
      fail(`${name} must be a positive integer`);
      return fallback;
    }
  };
  const trustProxy = environment.TRUST_PROXY ?? 'false';
  if (
    trustProxy !== 'false' &&
    (!/^(0|[1-9]\d*)$/.test(trustProxy) ||
      !Number.isSafeInteger(Number(trustProxy)))
  ) {
    fail('TRUST_PROXY must be false or a non-negative integer');
  }
  const mailTransport = environment.MAIL_TRANSPORT ?? 'smtp';
  const smtpHost = environment.SMTP_HOST ?? 'localhost';
  const smtpPort = environment.SMTP_PORT ?? '1025';
  const smtpSecure = environment.SMTP_SECURE ?? 'false';
  const smtpRequireTls =
    environment.SMTP_REQUIRE_TLS?.trim() || (production ? 'true' : 'false');
  const allowUnauthenticatedSmtp =
    environment.ALLOW_UNAUTHENTICATED_SMTP ?? 'false';
  const smtpUser = environment.SMTP_USER?.trim();
  const smtpPassword = environment.SMTP_PASSWORD;
  const mailFrom = environment.MAIL_FROM ?? 'Naillog <no-reply@naillog.local>';
  const adminWebUrl =
    environment.ADMIN_WEB_URL ?? 'http://localhost:3000/admin';
  const minioPublicEndpoint =
    environment.MINIO_PUBLIC_ENDPOINT ?? 'http://localhost:9000';
  const backupDirectory = environment.BACKUP_DIR?.trim() || '/backups';
  const backupCron = environment.BACKUP_CRON?.trim() || '0 2 * * *';
  const configuredBackupEnabled = environment.BACKUP_ENABLED?.trim();
  if (
    configuredBackupEnabled &&
    !['true', 'false'].includes(configuredBackupEnabled.toLowerCase())
  ) {
    fail('BACKUP_ENABLED must be true or false');
  }
  if (!isAbsolute(backupDirectory)) {
    fail('BACKUP_DIR must be an absolute path');
  }
  const backupEnabled = configuredBackupEnabled
    ? configuredBackupEnabled.toLowerCase() === 'true'
    : environment.NODE_ENV === 'production';
  const reportMaxBytes = integer(
    environment.REPORT_MAX_BYTES,
    52_428_800,
    'REPORT_MAX_BYTES',
  );
  const reportMaxConcurrency = integer(
    environment.REPORT_MAX_CONCURRENCY,
    2,
    'REPORT_MAX_CONCURRENCY',
  );
  const reportImageMaxPixels = integer(
    environment.REPORT_IMAGE_MAX_PX,
    1_600,
    'REPORT_IMAGE_MAX_PX',
  );
  const reportMaxPhotos = integer(
    environment.REPORT_MAX_PHOTOS,
    40,
    'REPORT_MAX_PHOTOS',
  );
  const reportZipMaxFiles = integer(
    environment.REPORT_ZIP_MAX_FILES,
    200,
    'REPORT_ZIP_MAX_FILES',
  );
  const reportZipMaxBytes = integer(
    environment.REPORT_ZIP_MAX_BYTES,
    1_073_741_824,
    'REPORT_ZIP_MAX_BYTES',
  );
  const photoExportRetentionHours = integer(
    environment.PHOTO_EXPORT_RETENTION_HOURS,
    72,
    'PHOTO_EXPORT_RETENTION_HOURS',
  );
  const photoExportUrlSeconds = integer(
    environment.PHOTO_EXPORT_URL_SECONDS,
    300,
    'PHOTO_EXPORT_URL_SECONDS',
  );
  const minioExportBucket =
    environment.MINIO_EXPORT_BUCKET?.trim() || 'naillog-exports';
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(minioExportBucket)) {
    fail('MINIO_EXPORT_BUCKET must be a valid bucket name');
  }
  if (minioExportBucket === environment.MINIO_BUCKET?.trim()) {
    fail('MINIO_EXPORT_BUCKET must differ from MINIO_BUCKET');
  }
  const required = [
    'DATABASE_URL',
    'FRONTEND_URL',
    'JWT_SECRET',
    'NATIONAL_ID_HASH_KEY',
    'COOKIE_SECURE',
    'MINIO_ENDPOINT',
    'MINIO_ACCESS_KEY',
    'MINIO_SECRET_KEY',
    'MINIO_BUCKET',
  ];
  const missing = required.filter((name) => !environment[name]?.trim());
  if (missing.length) {
    fail(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if ((environment.JWT_SECRET?.length ?? 0) < 32) {
    fail('JWT_SECRET must be at least 32 characters');
  }
  if ((environment.NATIONAL_ID_HASH_KEY?.length ?? 0) < 32) {
    fail('NATIONAL_ID_HASH_KEY must be at least 32 characters');
  }
  if (
    !['true', 'false'].includes((environment.COOKIE_SECURE ?? '').toLowerCase())
  ) {
    fail('COOKIE_SECURE must be true or false');
  }
  if (!['smtp', 'console'].includes(mailTransport)) {
    fail('MAIL_TRANSPORT must be smtp or console');
  }
  if (mailTransport === 'console' && environment.NODE_ENV !== 'development') {
    fail('MAIL_TRANSPORT=console is only allowed in development');
  }
  if (!/^[1-9]\d*$/.test(smtpPort)) {
    fail('SMTP_PORT must be a positive integer');
  }
  if (!smtpHost.trim() || !mailFrom.trim()) {
    fail('SMTP_HOST and MAIL_FROM must not be empty');
  }
  if (smtpUser && !smtpPassword) {
    fail('SMTP_PASSWORD must be set when SMTP_USER is set');
  }
  if (!['true', 'false'].includes(smtpSecure.toLowerCase())) {
    fail('SMTP_SECURE must be true or false');
  }
  if (!['true', 'false'].includes(smtpRequireTls.toLowerCase())) {
    fail('SMTP_REQUIRE_TLS must be true or false');
  }
  if (!['true', 'false'].includes(allowUnauthenticatedSmtp.toLowerCase())) {
    fail('ALLOW_UNAUTHENTICATED_SMTP must be true or false');
  }

  const accessTtl = environment.JWT_ACCESS_TTL ?? '15m';
  if (!/^[1-9]\d*(s|m|h)$/.test(accessTtl)) {
    fail('JWT_ACCESS_TTL must be a positive number followed by s, m, or h');
  }

  try {
    new URL(environment.FRONTEND_URL!);
  } catch {
    fail('FRONTEND_URL must be an absolute URL');
  }
  try {
    const minioEndpoint = new URL(environment.MINIO_ENDPOINT!);
    if (!['http:', 'https:'].includes(minioEndpoint.protocol)) {
      throw new Error();
    }
  } catch {
    fail('MINIO_ENDPOINT must be an absolute HTTP(S) URL');
  }
  try {
    const publicMinioEndpoint = new URL(minioPublicEndpoint);
    if (!['http:', 'https:'].includes(publicMinioEndpoint.protocol)) {
      throw new Error();
    }
  } catch {
    fail('MINIO_PUBLIC_ENDPOINT must be an absolute HTTP(S) URL');
  }
  try {
    const adminUrl = new URL(adminWebUrl);
    if (!['http:', 'https:'].includes(adminUrl.protocol)) throw new Error();
  } catch {
    fail('ADMIN_WEB_URL must be an absolute HTTP(S) URL');
  }
  if ((environment.MINIO_BUCKET?.length ?? 0) < 3) {
    fail('MINIO_BUCKET must contain at least 3 characters');
  }

  if (errors.length) {
    throw new Error(
      `Invalid production configuration:\n- ${[...new Set(errors)].join('\n- ')}`,
    );
  }
  return {
    ...environment,
    TRUST_PROXY: trustProxy,
    JWT_ACCESS_TTL: accessTtl,
    MAIL_TRANSPORT: mailTransport,
    SMTP_HOST: smtpHost,
    SMTP_PORT: smtpPort,
    SMTP_USER: smtpUser,
    SMTP_PASSWORD: smtpPassword,
    SMTP_SECURE: smtpSecure.toLowerCase(),
    SMTP_REQUIRE_TLS: smtpRequireTls.toLowerCase(),
    ALLOW_UNAUTHENTICATED_SMTP: allowUnauthenticatedSmtp.toLowerCase(),
    MAIL_FROM: mailFrom,
    ADMIN_WEB_URL: adminWebUrl,
    MINIO_PUBLIC_ENDPOINT: minioPublicEndpoint,
    BACKUP_DIR: backupDirectory,
    BACKUP_CRON: backupCron,
    BACKUP_ENABLED: String(backupEnabled),
    REPORT_MAX_BYTES: String(reportMaxBytes),
    REPORT_MAX_CONCURRENCY: String(reportMaxConcurrency),
    REPORT_IMAGE_MAX_PX: String(reportImageMaxPixels),
    REPORT_MAX_PHOTOS: String(reportMaxPhotos),
    REPORT_ZIP_MAX_FILES: String(reportZipMaxFiles),
    REPORT_ZIP_MAX_BYTES: String(reportZipMaxBytes),
    MINIO_EXPORT_BUCKET: minioExportBucket,
    PHOTO_EXPORT_RETENTION_HOURS: String(photoExportRetentionHours),
    PHOTO_EXPORT_URL_SECONDS: String(photoExportUrlSeconds),
  };
}

function positiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined || value.trim() === '') return fallback;
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`${name} must be a positive integer`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}
