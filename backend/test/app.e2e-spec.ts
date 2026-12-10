import { Test, TestingModule } from '@nestjs/testing';
import { VersioningType } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { StorageService } from './../src/media/storage.service';
import { PrismaService } from './../src/prisma/prisma.service';
import { InMemoryStorageFake } from './storage.fake';
import { configureHttpSecurity } from '../src/config/http-security';

describe('Health endpoint (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    backupRun: { findMany: jest.fn().mockResolvedValue([]) },
  };

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureHttpSecurity(app, 'false');
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: '1',
    });
    await app.init();
  });

  it('keeps health unversioned and returns 404 for unknown v1 routes', async () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' })
      .then(() =>
        request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404),
      );
  });

  it('sets Helmet security headers and disables X-Powered-By', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
  });

  afterEach(async () => {
    await app.close();
  });
});
