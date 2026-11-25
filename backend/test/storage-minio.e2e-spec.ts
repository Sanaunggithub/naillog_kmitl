import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { StorageService } from '../src/media/storage.service';

const minioDescribe =
  process.env.MINIO_E2E === 'true' ? describe : describe.skip;

minioDescribe(
  'Real MinIO storage (optional e2e)',
  () => {
    it('creates/checks the bucket, stores an object, and returns a presigned URL', async () => {
      const storage = new StorageService(new ConfigService(process.env));
      const key = `e2e/${randomUUID()}.png`;

      try {
        await storage.putObject(key, Buffer.from('minio-e2e-object'));
        const url = await storage.presignedGetUrl(key);
        expect(url).toMatch(/^https?:\/\//);
      } finally {
        await storage.removeObject(key);
      }
    });
  },
  30_000,
);
