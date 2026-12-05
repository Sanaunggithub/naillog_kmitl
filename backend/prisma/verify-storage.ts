import { PrismaClient } from '@prisma/client';
import { Client } from 'minio';

const prisma = new PrismaClient();

function createStorageClient(): { bucket: string; client: Client } {
  const endpointValue = process.env.MINIO_ENDPOINT;
  const accessKey = process.env.MINIO_ACCESS_KEY;
  const secretKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_BUCKET;

  if (!endpointValue || !accessKey || !secretKey || !bucket) {
    throw new Error(
      'MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, and MINIO_BUCKET are required',
    );
  }

  const endpoint = new URL(endpointValue);
  if (!['http:', 'https:'].includes(endpoint.protocol)) {
    throw new Error('MINIO_ENDPOINT must be an absolute HTTP(S) URL');
  }

  return {
    bucket,
    client: new Client({
      endPoint: endpoint.hostname,
      port: endpoint.port
        ? Number(endpoint.port)
        : endpoint.protocol === 'https:'
          ? 443
          : 80,
      useSSL: endpoint.protocol === 'https:',
      accessKey,
      secretKey,
      region: process.env.MINIO_REGION ?? 'us-east-1',
    }),
  };
}

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String(error.code);
  }
  return '';
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }

  const storage = createStorageClient();
  const consents = await prisma.patientConsent.findMany({
    where: { signatureFileKey: { not: null } },
    select: { signatureFileKey: true },
  });
  const photos = await prisma.photo.findMany({
    select: { originalFileKey: true, thumbnailFileKey: true },
  });

  const keys = new Map<string, string>();
  for (const consent of consents) {
    if (consent.signatureFileKey) {
      keys.set(consent.signatureFileKey, 'consent signature');
    }
  }
  for (const photo of photos) {
    keys.set(photo.originalFileKey, 'photo original');
    if (photo.thumbnailFileKey) {
      keys.set(photo.thumbnailFileKey, 'photo thumbnail');
    }
  }

  if (!(await storage.client.bucketExists(storage.bucket))) {
    for (const [key, kind] of keys) {
      console.error(`MISSING ${kind}: ${key}`);
    }
    throw new Error(`Storage bucket does not exist: ${storage.bucket}`);
  }

  let checked = 0;
  let missing = 0;
  for (const [key, kind] of keys) {
    checked += 1;
    try {
      await storage.client.statObject(storage.bucket, key);
    } catch (error) {
      missing += 1;
      const code = errorCode(error);
      const statusCode =
        typeof error === 'object' && error !== null && 'statusCode' in error
          ? Number(error.statusCode)
          : 0;
      if (
        ['NoSuchKey', 'NotFound', 'NoSuchObject'].includes(code) ||
        statusCode === 404
      ) {
        console.error(`MISSING ${kind}: ${key}`);
      } else {
        console.error(
          `ERROR ${kind}: ${key}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  console.log(`Verified ${checked} storage keys: ${missing} missing or inaccessible`);
  if (missing > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error('Storage verification failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
