import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'minio';
import type { Readable } from 'node:stream';

export interface ExportObjectInfo {
  size: number;
  lastModified: Date;
  downloadName: string | null;
}

@Injectable()
export class StorageService {
  private readonly client: Client;
  private readonly presigningClient: Client;
  private readonly bucket: string;
  private bucketReady: Promise<void> | null = null;
  private readonly exportBucket: string;
  private readonly exportRetentionHours: number;
  private exportBucketReady: Promise<void> | null = null;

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
    this.exportBucket =
      config.get<string>('MINIO_EXPORT_BUCKET') ?? 'naillog-exports';
    this.exportRetentionHours = Number(
      config.get<string>('PHOTO_EXPORT_RETENTION_HOURS') ?? '72',
    );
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

  /**
   * Photo exports live in their own bucket so backups never copy them and a
   * lifecycle rule can expire the whole bucket. The app also sweeps it
   * (removeExportsOlderThan) in case the storage ignores lifecycle rules.
   */
  /**
   * @param maxBytes upper bound of the stream's length. The client only uses
   *   it to choose the multipart part size, which it buffers in memory;
   *   without it each part would be hundreds of megabytes.
   */
  async putExportObject(
    key: string,
    contents: Readable,
    downloadName: string,
    maxBytes: number,
  ): Promise<void> {
    await this.ensureExportBucket();
    await this.client.putObject(this.exportBucket, key, contents, maxBytes, {
      'Content-Type': 'application/zip',
      'X-Amz-Meta-Download-Name': downloadName,
    });
  }

  async exportObjectInfo(key: string): Promise<ExportObjectInfo | null> {
    try {
      const stat = await this.client.statObject(this.exportBucket, key);
      const name: unknown = stat.metaData?.['download-name'];
      return {
        size: stat.size,
        lastModified: stat.lastModified,
        downloadName: typeof name === 'string' ? name : null,
      };
    } catch (error) {
      if (isMissingStorageObject(error)) return null;
      throw error;
    }
  }

  async removeExportObject(key: string): Promise<void> {
    await this.client.removeObject(this.exportBucket, key);
  }

  /** A link that downloads (not shows) the export under downloadName. */
  async presignedExportUrl(
    key: string,
    expirySeconds: number,
    downloadName: string,
  ): Promise<string> {
    const safeName = downloadName.replace(/[^A-Za-z0-9._-]/g, '_');
    return this.presigningClient.presignedGetObject(
      this.exportBucket,
      key,
      expirySeconds,
      { 'response-content-disposition': `attachment; filename="${safeName}"` },
    );
  }

  /** Deletes exports last modified before `cutoff`; returns how many. */
  async removeExportsOlderThan(cutoff: Date): Promise<number> {
    if (!(await this.client.bucketExists(this.exportBucket))) return 0;
    const stale: string[] = [];
    const objects: AsyncIterable<{ name?: string; lastModified?: Date }> =
      this.client.listObjectsV2(this.exportBucket, '', true);
    for await (const object of objects) {
      if (object.name && object.lastModified && object.lastModified < cutoff) {
        stale.push(object.name);
      }
    }
    for (let index = 0; index < stale.length; index += 1000) {
      await this.client.removeObjects(
        this.exportBucket,
        stale.slice(index, index + 1000),
      );
    }
    return stale.length;
  }

  private async ensureExportBucket(): Promise<void> {
    this.exportBucketReady ??= (async () => {
      if (!(await this.client.bucketExists(this.exportBucket))) {
        await this.client.makeBucket(this.exportBucket);
      }
      const days = Math.max(1, Math.ceil(this.exportRetentionHours / 24));
      await this.client
        .setBucketLifecycle(this.exportBucket, {
          Rule: [
            {
              ID: 'expire-photo-exports',
              Status: 'Enabled',
              Filter: { Prefix: '' },
              Expiration: { Days: days },
            },
          ],
        })
        .catch(() => undefined);
    })().catch((error: unknown) => {
      this.exportBucketReady = null;
      throw error;
    });
    await this.exportBucketReady;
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
