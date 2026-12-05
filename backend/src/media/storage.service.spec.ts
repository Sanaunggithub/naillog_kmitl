import { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';

describe('StorageService presigned GET URLs', () => {
  it('signs against the public endpoint for five minutes', async () => {
    const storage = new StorageService(
      new ConfigService({
        MINIO_ENDPOINT: 'http://minio:9000',
        MINIO_PUBLIC_ENDPOINT: 'http://localhost:9000',
        MINIO_ACCESS_KEY: 'test-access-key',
        MINIO_SECRET_KEY: 'test-secret-key',
        MINIO_BUCKET: 'naillog-test',
        MINIO_REGION: 'us-east-1',
      }),
    );

    const url = new URL(await storage.presignedGetUrl('photos/test.png'));

    expect(url.host).toBe('localhost:9000');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
  });
});
