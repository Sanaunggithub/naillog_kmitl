import { OpenAPIObject } from '@nestjs/swagger';

export interface RegisteredRoute {
  method: string;
  path: string;
}

export function checkRoutes(
  routes: RegisteredRoute[],
  document: OpenAPIObject,
): string[] {
  const findings: string[] = [];
  for (const route of routes) {
    const path = route.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
    const method = route.method.toLowerCase();
    const label = `${method.toUpperCase()} ${path}`;
    if (
      ![
        'get',
        'post',
        'put',
        'patch',
        'delete',
        'options',
        'head',
        'trace',
      ].includes(method)
    ) {
      findings.push(`${label}: unsupported HTTP method`);
      continue;
    }
    const operation =
      document.paths[path]?.[
        method as
          | 'get'
          | 'post'
          | 'put'
          | 'patch'
          | 'delete'
          | 'options'
          | 'head'
          | 'trace'
      ];
    if (!operation) {
      findings.push(`${label}: missing from OpenAPI`);
      continue;
    }
    if (!operation.summary?.trim()) findings.push(`${label}: missing summary`);
    const success = Object.entries(operation.responses).filter(([status]) =>
      /^2\d\d$/.test(status),
    );
    if (
      !success.some(([status, response]) =>
        status === '204' || status === '205'
          ? true
          : response !== undefined &&
            !('$ref' in response) &&
            Object.values(response.content ?? {}).some((media) =>
              Boolean(media.schema),
            ),
      )
    )
      findings.push(`${label}: missing success response schema`);
    const publicRoute = operation.description?.includes('Public route.');
    const protectedRoute = operation.description?.match(
      /Roles: .+Interfaces: /s,
    );
    const security = operation.security;
    if (
      !(publicRoute && security?.length === 0) &&
      !(
        protectedRoute &&
        security?.some((requirement) => 'cookie' in requirement)
      )
    ) {
      findings.push(`${label}: missing authentication or roles description`);
    }
  }
  return findings;
}
