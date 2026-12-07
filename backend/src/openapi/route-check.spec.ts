import { OpenAPIObject } from '@nestjs/swagger';
import { checkRoutes } from './route-check';

const route = [{ method: 'get', path: '/api/v1/patients/:id' }];

function document(
  operation?: OpenAPIObject['paths'][string]['get'],
): OpenAPIObject {
  return {
    openapi: '3.0.0',
    info: { title: 'test', version: '1' },
    paths: operation ? { '/api/v1/patients/{id}': { get: operation } } : {},
  };
}

describe('OpenAPI route completeness', () => {
  it('reports a missing operation', () => {
    expect(checkRoutes(route, document())).toContain(
      'GET /api/v1/patients/{id}: missing from OpenAPI',
    );
  });

  it('reports each missing summary, response schema and access description', () => {
    expect(
      checkRoutes(
        route,
        document({ responses: { 200: { description: 'OK' } } }),
      ),
    ).toHaveLength(3);
  });

  it('accepts a public no-content response', () => {
    expect(
      checkRoutes(
        route,
        document({
          summary: 'Test',
          description: 'Public route.',
          security: [],
          responses: { 204: { description: 'No content' } },
        }),
      ),
    ).toEqual([]);
  });

  it('requires cookie security for protected routes', () => {
    const operation: NonNullable<OpenAPIObject['paths'][string]['get']> = {
      summary: 'Test',
      description: 'Roles: doctor. Interfaces: app.',
      security: [],
      responses: {
        200: {
          description: 'OK',
          content: { 'application/json': { schema: { type: 'object' } } },
        },
      },
    };
    expect(checkRoutes(route, document(operation))).toContain(
      'GET /api/v1/patients/{id}: missing authentication or roles description',
    );
    operation.security = [{ cookie: [] }];
    expect(checkRoutes(route, document(operation))).toEqual([]);
  });
});
