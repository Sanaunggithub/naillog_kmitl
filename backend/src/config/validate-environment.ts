import { isAbsolute } from 'node:path';

type Environment = Record<string, string | undefined>;

export function validateEnvironment(environment: Environment): Environment {
  const mailTransport = environment.MAIL_TRANSPORT ?? 'smtp';
  const smtpHost = environment.SMTP_HOST ?? 'localhost';
  const smtpPort = environment.SMTP_PORT ?? '1025';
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
    throw new Error('BACKUP_ENABLED must be true or false');
  }
  if (!isAbsolute(backupDirectory)) {
    throw new Error('BACKUP_DIR must be an absolute path');
  }
  const backupEnabled = configuredBackupEnabled
    ? configuredBackupEnabled.toLowerCase() === 'true'
    : environment.NODE_ENV === 'production';
  const reportMaxBytes = positiveInteger(
    environment.REPORT_MAX_BYTES,
    52_428_800,
    'REPORT_MAX_BYTES',
  );
  const reportMaxConcurrency = positiveInteger(
    environment.REPORT_MAX_CONCURRENCY,
    2,
    'REPORT_MAX_CONCURRENCY',
  );
  const reportImageMaxPixels = positiveInteger(
    environment.REPORT_IMAGE_MAX_PX,
    1_600,
    'REPORT_IMAGE_MAX_PX',
  );
  const reportMaxPhotos = positiveInteger(
    environment.REPORT_MAX_PHOTOS,
    40,
    'REPORT_MAX_PHOTOS',
  );
  const reportZipMaxFiles = positiveInteger(
    environment.REPORT_ZIP_MAX_FILES,
    200,
    'REPORT_ZIP_MAX_FILES',
  );
  const reportZipMaxBytes = positiveInteger(
    environment.REPORT_ZIP_MAX_BYTES,
    1_073_741_824,
    'REPORT_ZIP_MAX_BYTES',
  );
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
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}`,
    );
  }

  if ((environment.JWT_SECRET?.length ?? 0) < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters');
  }
  if ((environment.NATIONAL_ID_HASH_KEY?.length ?? 0) < 32) {
    throw new Error('NATIONAL_ID_HASH_KEY must be at least 32 characters');
  }
  if (!['true', 'false'].includes(environment.COOKIE_SECURE!.toLowerCase())) {
    throw new Error('COOKIE_SECURE must be true or false');
  }
  if (
    environment.NODE_ENV === 'production' &&
    environment.COOKIE_SECURE!.toLowerCase() !== 'true'
  ) {
    throw new Error('COOKIE_SECURE must be true in production');
  }
  if (!['smtp', 'console'].includes(mailTransport)) {
    throw new Error('MAIL_TRANSPORT must be smtp or console');
  }
  if (mailTransport === 'console' && environment.NODE_ENV !== 'development') {
    throw new Error('MAIL_TRANSPORT=console is only allowed in development');
  }
  if (!/^[1-9]\d*$/.test(smtpPort)) {
    throw new Error('SMTP_PORT must be a positive integer');
  }
  if (!smtpHost.trim() || !mailFrom.trim()) {
    throw new Error('SMTP_HOST and MAIL_FROM must not be empty');
  }

  const accessTtl = environment.JWT_ACCESS_TTL ?? '15m';
  if (!/^[1-9]\d*(s|m|h)$/.test(accessTtl)) {
    throw new Error(
      'JWT_ACCESS_TTL must be a positive number followed by s, m, or h',
    );
  }

  try {
    new URL(environment.FRONTEND_URL!);
  } catch {
    throw new Error('FRONTEND_URL must be an absolute URL');
  }
  try {
    const minioEndpoint = new URL(environment.MINIO_ENDPOINT!);
    if (!['http:', 'https:'].includes(minioEndpoint.protocol)) {
      throw new Error();
    }
  } catch {
    throw new Error('MINIO_ENDPOINT must be an absolute HTTP(S) URL');
  }
  try {
    const publicMinioEndpoint = new URL(minioPublicEndpoint);
    if (!['http:', 'https:'].includes(publicMinioEndpoint.protocol)) {
      throw new Error();
    }
  } catch {
    throw new Error('MINIO_PUBLIC_ENDPOINT must be an absolute HTTP(S) URL');
  }
  try {
    const adminUrl = new URL(adminWebUrl);
    if (!['http:', 'https:'].includes(adminUrl.protocol)) throw new Error();
  } catch {
    throw new Error('ADMIN_WEB_URL must be an absolute HTTP(S) URL');
  }
  if ((environment.MINIO_BUCKET?.length ?? 0) < 3) {
    throw new Error('MINIO_BUCKET must contain at least 3 characters');
  }

  return {
    ...environment,
    JWT_ACCESS_TTL: accessTtl,
    MAIL_TRANSPORT: mailTransport,
    SMTP_HOST: smtpHost,
    SMTP_PORT: smtpPort,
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
