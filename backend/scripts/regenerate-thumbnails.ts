import { PrismaClient } from '@prisma/client';
import { Client } from 'minio';
import type { Readable } from 'node:stream';
import {
  Candidate,
  parseArgs,
  RegenerationDependencies,
  runRegeneration,
} from './regenerate-thumbnails-core';

const prisma = new PrismaClient();

function storageClient(): { client: Client; bucket: string } {
  const { MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, MINIO_BUCKET } =
    process.env;
  if (
    !MINIO_ENDPOINT ||
    !MINIO_ACCESS_KEY ||
    !MINIO_SECRET_KEY ||
    !MINIO_BUCKET
  ) {
    throw new Error('Storage configuration is missing');
  }
  const endpoint = new URL(MINIO_ENDPOINT);
  if (!['http:', 'https:'].includes(endpoint.protocol)) {
    throw new Error('Invalid storage endpoint');
  }
  return {
    bucket: MINIO_BUCKET,
    client: new Client({
      endPoint: endpoint.hostname,
      port: endpoint.port
        ? Number(endpoint.port)
        : endpoint.protocol === 'https:'
          ? 443
          : 80,
      useSSL: endpoint.protocol === 'https:',
      accessKey: MINIO_ACCESS_KEY,
      secretKey: MINIO_SECRET_KEY,
      region: process.env.MINIO_REGION ?? 'us-east-1',
    }),
  };
}

async function loadCandidate(
  kind: Candidate['kind'],
  id: string,
): Promise<Candidate | null> {
  if (kind === 'clinical') {
    const row = await prisma.photo.findUnique({ where: { id } });
    return (
      row && {
        kind,
        id: row.id,
        hospitalId: row.hospitalId,
        patientId: row.patientId,
        original: row.originalFileKey,
        thumbnail: row.thumbnailFileKey,
        display: row.displayFileKey,
        rotation: row.rotationDegrees,
        crop: row.cropSettings,
      }
    );
  }
  const row = await prisma.patientPhoto.findUnique({ where: { id } });
  return (
    row && {
      kind,
      id: row.id,
      hospitalId: row.hospitalId,
      patientId: row.patientId,
      original: row.fileKey,
    }
  );
}

function isMissingObject(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? error.code
      : null;
  return code === 'NoSuchKey' || code === 'NotFound';
}

function dependencies(
  client: Client,
  bucket: string,
): RegenerationDependencies {
  return {
    async thumbnailExists(key) {
      try {
        await client.statObject(bucket, key);
        return true;
      } catch (error) {
        if (isMissingObject(error)) return false;
        throw error;
      }
    },
    async readOriginal(key) {
      let stream: Readable;
      try {
        stream = await client.getObject(bucket, key);
      } catch (error) {
        if (isMissingObject(error)) return null;
        throw error;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of stream) {
        const buffer = Buffer.from(chunk as Uint8Array);
        size += buffer.length;
        if (size > 25 * 1024 * 1024) {
          stream.destroy();
          throw new Error('Original exceeds size limit');
        }
        chunks.push(buffer);
      }
      return Buffer.concat(chunks);
    },
    async writeThumbnail(key, thumbnail) {
      await client.putObject(bucket, key, thumbnail, thumbnail.length, {
        'Content-Type': 'image/jpeg',
      });
    },
    async withValidatedTarget(candidate, target, write) {
      await prisma.$transaction(
        async (tx) => {
          if (candidate.kind === 'clinical') {
            await tx.$queryRaw`SELECT id FROM photos WHERE id = ${candidate.id}::uuid FOR UPDATE`;
          } else {
            await tx.$queryRaw`SELECT id FROM patient_photos WHERE id = ${candidate.id}::uuid FOR UPDATE`;
          }
          // Read through the transaction: the lock protects the snapshot until upload.
          const row =
            candidate.kind === 'clinical'
              ? await tx.photo.findUnique({ where: { id: candidate.id } })
              : await tx.patientPhoto.findUnique({
                  where: { id: candidate.id },
                });
          if (!row) throw new Error('Photo changed');
          const unchanged =
            candidate.kind === 'clinical' && 'originalFileKey' in row
              ? row.hospitalId === candidate.hospitalId &&
                row.patientId === candidate.patientId &&
                row.originalFileKey === candidate.original &&
                row.thumbnailFileKey === candidate.thumbnail &&
                row.displayFileKey === candidate.display &&
                row.rotationDegrees === candidate.rotation &&
                JSON.stringify(row.cropSettings) ===
                  JSON.stringify(candidate.crop)
              : candidate.kind === 'profile' &&
                'fileKey' in row &&
                row.hospitalId === candidate.hospitalId &&
                row.patientId === candidate.patientId &&
                row.fileKey === candidate.original;
          if (!unchanged) throw new Error('Photo changed');

          const profileBase = target.endsWith('.thumbnail.jpg')
            ? target.slice(0, -'.thumbnail.jpg'.length)
            : '';
          const [photos, profiles, signatures] = await Promise.all([
            tx.photo.count({
              where: {
                OR: [
                  { originalFileKey: target },
                  { displayFileKey: target },
                  {
                    thumbnailFileKey: target,
                    ...(candidate.kind === 'clinical'
                      ? { id: { not: candidate.id } }
                      : {}),
                  },
                ],
              },
            }),
            tx.patientPhoto.findMany({
              where: {
                OR: [
                  { fileKey: target },
                  ...(profileBase
                    ? [{ fileKey: { startsWith: `${profileBase}.` } }]
                    : []),
                ],
              },
              select: { id: true, fileKey: true },
            }),
            tx.patientConsent.count({ where: { signatureFileKey: target } }),
          ]);
          const profileCollision = profiles.some((profile) => {
            if (profile.fileKey === target) return true;
            if (candidate.kind === 'profile' && profile.id === candidate.id)
              return false;
            const extension = profile.fileKey.lastIndexOf('.');
            return (
              extension > profile.fileKey.lastIndexOf('/') &&
              `${profile.fileKey.slice(0, extension)}.thumbnail.jpg` === target
            );
          });
          if (photos || profileCollision || signatures)
            throw new Error('Key collision');
          await write();
        },
        { timeout: 60000 },
      );
    },
  };
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const { client, bucket } = storageClient();
  if (!(await client.bucketExists(bucket)))
    throw new Error('Storage bucket unavailable');
  const counts = await runRegeneration(
    options,
    dependencies(client, bucket),
    async (kind, cursor, take) => {
      const query = {
        select: { id: true },
        orderBy: { id: 'asc' as const },
        take,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      };
      const rows =
        kind === 'clinical'
          ? await prisma.photo.findMany(query)
          : await prisma.patientPhoto.findMany(query);
      return rows.map((row) => row.id);
    },
    loadCandidate,
  );
  console.log(JSON.stringify(counts));
  if (counts.failed) process.exitCode = 1;
}

main()
  .catch(() => {
    console.error(
      'Thumbnail regeneration failed; check configuration and arguments.',
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
