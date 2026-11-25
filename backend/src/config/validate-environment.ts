type Environment = Record<string, string | undefined>;

export function validateEnvironment(environment: Environment): Environment {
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
  if ((environment.MINIO_BUCKET?.length ?? 0) < 3) {
    throw new Error('MINIO_BUCKET must contain at least 3 characters');
  }

  return { ...environment, JWT_ACCESS_TTL: accessTtl };
}
