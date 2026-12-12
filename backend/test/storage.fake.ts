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
}
