const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL is required; e2e tests never use the development DATABASE_URL',
  );
}

const database = new URL(testDatabaseUrl);
const databaseName = decodeURIComponent(database.pathname.slice(1));
if (!/(^|[_-])test([_-]|$)/i.test(databaseName)) {
  throw new Error(
    'TEST_DATABASE_URL must point to a dedicated database whose name contains "test"',
  );
}
process.env.DATABASE_URL = testDatabaseUrl;
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.ADMIN_WEB_URL = 'http://localhost:3000/admin';
process.env.JWT_SECRET =
  'test-only-jwt-secret-value-with-at-least-thirty-two-characters';
process.env.NATIONAL_ID_HASH_KEY =
  'test-only-identity-hash-key-with-at-least-thirty-two-characters';
process.env.JWT_ACCESS_TTL = '15m';
process.env.COOKIE_SECURE = 'false';
process.env.MINIO_ENDPOINT ??= 'http://127.0.0.1:9000';
process.env.MINIO_PUBLIC_ENDPOINT ??= 'http://127.0.0.1:9000';
process.env.MINIO_ACCESS_KEY ??= 'test-minio-access-key';
process.env.MINIO_SECRET_KEY ??= 'test-minio-secret-key';
process.env.MINIO_BUCKET ??= 'naillog-test';
