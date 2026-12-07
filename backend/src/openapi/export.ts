import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { AppModule } from '../app.module';
import { createOpenApiDocument } from './openapi';

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, stable(item)]),
  );
}

async function main(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    bodyParser: false,
    abortOnError: false,
  });
  try {
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    const document = createOpenApiDocument(app);
    const target = resolve(process.cwd(), '../docs/openapi.json');
    await writeFile(target, `${JSON.stringify(stable(document), null, 2)}\n`);
    const operations = Object.values(document.paths).reduce(
      (count, path) => count + Object.keys(path).length,
      0,
    );
    console.log(
      `Wrote ${Object.keys(document.paths).length} paths, ${operations} operations.`,
    );
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error('OpenAPI export failed:', error);
  process.exitCode = 1;
});
