import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'minio';
import type { Readable } from 'node:stream';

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

  async getObject(key: string): Promise<Buffer | null> {
    const stream = await this.getObjectStream(key);
    if (!stream) return null;

    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      stream.once('error', (error: Error) => reject(error));
      stream.once('end', () => resolve(Buffer.concat(chunks)));
    });
  }

  async getObjectStream(key: string): Promise<Readable | null> {
    try {
      return await this.client.getObject(this.bucket, key);
    } catch (error) {
      if (isMissingStorageObject(error)) return null;
      throw error;
    }
  }

  async getObjectSize(key: string): Promise<number | null> {
    try {
      const stat = await this.client.statObject(this.bucket, key);
      return stat.size;
    } catch (error) {
      if (isMissingStorageObject(error)) return null;
      throw error;
    }
  }

  /**
   * @param downloadName optional ASCII file name; the browser shows the file
   *   inline and uses this name for "Save as" and downloads.
   */
  async presignedGetUrl(
    key: string,
    expirySeconds = 300,
    downloadName?: string,
  ): Promise<string> {
    if (!downloadName) {
      return this.presigningClient.presignedGetObject(
        this.bucket,
        key,
        expirySeconds,
      );
    }
    const safeName = downloadName.replace(/[^A-Za-z0-9._-]/g, '_');
    return this.presigningClient.presignedGetObject(
      this.bucket,
      key,
      expirySeconds,
      { 'response-content-disposition': `inline; filename="${safeName}"` },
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

function storageErrorCode(error: unknown): string | null {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return null;
}

function isMissingStorageObject(error: unknown): boolean {
  const code = storageErrorCode(error);
  return code === 'NoSuchKey' || code === 'NotFound';
}
