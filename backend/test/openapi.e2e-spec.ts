import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { createOpenApiDocument } from '../src/openapi/openapi';
import { StorageService } from '../src/media/storage.service';
import { InMemoryStorageFake } from './storage.fake';
import { BACKUP_RUNNER } from '../src/backup/backup-runner';
import { FakeBackupRunner } from './fake-backup-runner';

describe('OpenAPI metadata', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(StorageService)
      .useValue(new InMemoryStorageFake())
      .overrideProvider(BACKUP_RUNNER)
      .useValue(new FakeBackupRunner())
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('documents versioned paths, unversioned health and cookie security', () => {
    const document = createOpenApiDocument(app);
    expect(document.paths['/health'].get?.security).toEqual([]);
    expect(document.paths['/api/v1/auth/app/login'].post?.security).toEqual([]);
    expect(document.paths['/api/v1/search'].get?.security).toEqual([
      { cookie: [] },
    ]);
    expect(document.paths['/api/v1/search'].get?.description).toContain(
      'doctor, hospital_staff, hospital_admin',
    );
    expect(document.components?.securitySchemes?.cookie).toEqual({
      type: 'apiKey',
      in: 'cookie',
      name: 'naillog_access_token',
    });
  });
});
