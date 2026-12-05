import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'minio';

@Injectable()
export class StorageService {
  private readonly client: Client;
  private readonly presigningClient: Client;
  private readonly bucket: string;
  private bucketReady: Promise<void> | null = null;

  constructor(config: ConfigService) {
    const endpoint = new URL(config.getOrThrow<string>('MINIO_ENDPOINT'));
    const publicEndpoint = new URL(
      config.getOrThrow<string>('MINIO_PUBLIC_ENDPOINT'),
    );
    const credentials = {
      accessKey: config.getOrThrow<string>('MINIO_ACCESS_KEY'),
      secretKey: config.getOrThrow<string>('MINIO_SECRET_KEY'),
      region: config.get<string>('MINIO_REGION') ?? 'us-east-1',
    };
    this.client = new Client({
      endPoint: endpoint.hostname,
      port: endpoint.port
        ? Number(endpoint.port)
        : endpoint.protocol === 'https:'
          ? 443
          : 80,
      useSSL: endpoint.protocol === 'https:',
      ...credentials,
    });
    this.presigningClient = new Client({
      endPoint: publicEndpoint.hostname,
      port: publicEndpoint.port
        ? Number(publicEndpoint.port)
        : publicEndpoint.protocol === 'https:'
          ? 443
          : 80,
      useSSL: publicEndpoint.protocol === 'https:',
      ...credentials,
    });
    this.bucket = config.getOrThrow<string>('MINIO_BUCKET');
  }

  async putObject(
    key: string,
    contents: Buffer,
    contentType = 'image/png',
  ): Promise<void> {
    await this.ensureBucket();
    await this.client.putObject(
      this.bucket,
      key,
      contents,
      contents.byteLength,
      { 'Content-Type': contentType },
    );
  }

  async removeObject(key: string): Promise<void> {
    await this.client.removeObject(this.bucket, key);
  }

  async presignedGetUrl(key: string, expirySeconds = 300): Promise<string> {
    return this.presigningClient.presignedGetObject(
      this.bucket,
      key,
      expirySeconds,
    );
  }

  private async ensureBucket(): Promise<void> {
    this.bucketReady ??= (async () => {
      if (!(await this.client.bucketExists(this.bucket))) {
        await this.client.makeBucket(this.bucket);
      }
    })();
    await this.bucketReady;
  }
}
