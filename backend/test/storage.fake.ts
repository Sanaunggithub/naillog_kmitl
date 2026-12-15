import { Readable } from 'node:stream';

export class InMemoryStorageFake {
  readonly objects = new Map<string, Buffer>();
  private readonly buckets = new Set<string>();

  bucketExists(bucket = 'naillog-test'): Promise<boolean> {
    return Promise.resolve(this.buckets.has(bucket));
  }

  makeBucket(bucket = 'naillog-test'): Promise<void> {
    this.buckets.add(bucket);
    return Promise.resolve();
  }

  async putObject(key: string, contents: Buffer): Promise<void> {
    if (!(await this.bucketExists())) await this.makeBucket();
    this.objects.set(key, Buffer.from(contents));
  }

  getObject(key: string): Promise<Buffer | null> {
    const object = this.objects.get(key);
    return Promise.resolve(object ? Buffer.from(object) : null);
  }

  getObjectStream(key: string): Promise<Readable | null> {
    const object = this.objects.get(key);
    return Promise.resolve(object ? Readable.from(Buffer.from(object)) : null);
  }

  getObjectSize(key: string): Promise<number | null> {
    return Promise.resolve(this.objects.get(key)?.byteLength ?? null);
  }

  removeObject(key: string): Promise<void> {
    this.objects.delete(key);
    return Promise.resolve();
  }

  presignedGetUrl(
    key: string,
    _expirySeconds?: number,
    downloadName?: string,
  ): Promise<string> {
    const url = `https://object-storage.test/presigned/${encodeURIComponent(key)}`;
    return Promise.resolve(
      downloadName
        ? `${url}?filename=${encodeURIComponent(downloadName)}`
        : url,
    );
  }

  /** Export bucket, kept apart from photo objects. */
  readonly exports = new Map<
    string,
    { contents: Buffer; lastModified: Date; downloadName: string }
  >();

  async putExportObject(
    key: string,
    contents: Readable,
    downloadName: string,
    maxBytes: number,
  ): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of contents) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array),
      );
    }
    const zip = Buffer.concat(chunks);
    if (zip.byteLength > maxBytes) {
      throw new Error(`Export exceeded its size bound (${maxBytes} bytes)`);
    }
    this.exports.set(key, {
      contents: zip,
      lastModified: new Date(),
      downloadName,
    });
  }

  exportObjectInfo(key: string): Promise<{
    size: number;
    lastModified: Date;
    downloadName: string;
  } | null> {
    const object = this.exports.get(key);
    return Promise.resolve(
      object
        ? {
            size: object.contents.byteLength,
            lastModified: object.lastModified,
            downloadName: object.downloadName,
          }
        : null,
    );
  }

  removeExportObject(key: string): Promise<void> {
    this.exports.delete(key);
    return Promise.resolve();
  }

  presignedExportUrl(
    key: string,
    _expirySeconds: number,
    downloadName: string,
  ): Promise<string> {
    return Promise.resolve(
      `https://object-storage.test/exports/${encodeURIComponent(key)}?filename=${encodeURIComponent(downloadName)}`,
    );
  }

  removeExportsOlderThan(cutoff: Date): Promise<number> {
    let removed = 0;
    for (const [key, object] of this.exports) {
      if (object.lastModified < cutoff) {
        this.exports.delete(key);
        removed += 1;
      }
    }
    return Promise.resolve(removed);
  }
}
