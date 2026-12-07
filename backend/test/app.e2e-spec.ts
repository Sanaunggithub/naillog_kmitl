import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, VersioningType } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { StorageService } from './../src/media/storage.service';
import { PrismaService } from './../src/prisma/prisma.service';
import { InMemoryStorageFake } from './storage.fake';

describe('Health endpoint (e2e)', () => {
  let app: INestApplication<App>;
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

    app = moduleFixture.createNestApplication();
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

  afterEach(async () => {
    await app.close();
  });
});
