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

  it('documents clinical uploads, consent, gallery and patient history', () => {
    const document = createOpenApiDocument(app);
    const upload = document.paths['/api/v1/patients/{patientId}/photos'].post!;
    expect(upload.description).toContain('doctor, hospital_staff');
    expect(upload.description).toContain('five minutes');
    expect(upload.requestBody).toMatchObject({
      content: {
        'multipart/form-data': {
          schema: {
            required: [
              'file',
              'area',
              'digit',
              'mode',
              'takenAt',
              'source',
              'clientSessionId',
              'idempotencyKey',
            ],
            properties: { file: { type: 'string', format: 'binary' } },
          },
        },
      },
    });
    for (const status of ['200', '201', '403', '409']) {
      expect(upload.responses[status]).toBeDefined();
    }
    expect(
      document.paths['/api/v1/patients/{id}/photo'].post?.requestBody,
    ).toMatchObject({
      content: {
        'multipart/form-data': {
          schema: {
            properties: { file: { type: 'string', format: 'binary' } },
          },
        },
      },
    });
    expect(
      document.paths['/api/v1/patients/{id}/consent/document'].get?.description,
    ).toContain('five minutes');
    expect(
      document.paths['/api/v1/patients/{patientId}/photos'].get?.description,
    ).toContain('five minutes');
    expect(
      document.paths['/api/v1/patients/{id}/history'].get?.responses['200'],
    ).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/PatientHistoryResponse' },
        },
      },
    });
    expect(
      document.paths['/api/v1/patients/{id}/restore'].post?.description,
    ).toContain('hospital_admin');
  });

  it('documents invitation states, administrator access, backup retention and CSV exports', () => {
    const document = createOpenApiDocument(app);
    for (const [path, method] of [
      ['/api/v1/invitations/preview', 'get'],
      ['/api/v1/invitations/accept-new', 'post'],
      ['/api/v1/invitations/accept-existing', 'post'],
    ] as const) {
      const operation = document.paths[path][method]!;
      expect(operation.security).toEqual([]);
      expect(operation.responses['410']).toMatchObject({
        description:
          'Codes: INVITATION_USED, INVITATION_EXPIRED, INVITATION_REVOKED.',
      });
    }
    expect(
      document.paths['/api/v1/invitations/accept-new'].post?.responses['409'],
    ).toMatchObject({
      description:
        'Codes: WRONG_FLOW, DUPLICATE_IDENTIFIER, INVALID_INVITATION_SCOPE.',
    });
    const retention = document.paths['/api/v1/system-admin/backups/retention'];
    expect(retention.put?.description).toContain('system_admin_web');
    expect(retention.put?.security).toEqual([{ cookie: [] }]);
    expect(retention.put?.responses['200']).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/BackupRetentionResponse' },
        },
      },
    });
    for (const path of [
      '/api/v1/system-admin/audit-logs/export',
      '/api/v1/hospital-admin/audit-logs/export',
    ]) {
      expect(document.paths[path].get?.responses['200']).toMatchObject({
        content: {
          'text/csv': { schema: { type: 'string', format: 'binary' } },
        },
      });
      expect(document.paths[path].get?.responses['413']).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
          },
        },
      });
    }
    expect(document.paths['/health'].get?.responses['503']).toBeDefined();
  });
});
