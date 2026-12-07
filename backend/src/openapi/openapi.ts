import { INestApplication } from '@nestjs/common';
import { ModulesContainer, Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { INTERFACES_KEY } from '../auth/decorators/interfaces.decorator';

export function createOpenApiDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Naillog API')
    .setVersion('1')
    .addServer('http://localhost:3001')
    .addCookieAuth('naillog_access_token', { type: 'apiKey', in: 'cookie' })
    .addSecurityRequirements('cookie')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  const reflector = app.get(Reflector);
  const methods = new Map<
    string,
    {
      public: boolean;
      roles: string[] | undefined;
      interfaces: string[] | undefined;
    }
  >();
  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const controller = wrapper.metatype;
      if (!controller) continue;
      const prototype = controller.prototype as object;
      for (const name of Object.getOwnPropertyNames(prototype)) {
        const handler: unknown = Object.getOwnPropertyDescriptor(
          prototype,
          name,
        )?.value;
        if (typeof handler !== 'function') continue;
        const targets = [handler, controller];
        methods.set(`${controller.name}_${name}`, {
          public:
            reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) ??
            false,
          roles: reflector.getAllAndOverride<string[]>(ROLES_KEY, targets),
          interfaces: reflector.getAllAndOverride<string[]>(
            INTERFACES_KEY,
            targets,
          ),
        });
      }
    }
  }
  for (const path of Object.values(document.paths)) {
    for (const method of [
      'get',
      'post',
      'put',
      'patch',
      'delete',
      'options',
      'head',
      'trace',
    ] as const) {
      const operation = path[method];
      if (!operation) continue;
      const metadata = methods.get(
        (operation.operationId ?? '').replace(/_v[^_]+$/, ''),
      );
      if (!metadata) continue;
      operation.security = metadata.public ? [] : [{ cookie: [] }];
      const access = metadata.public
        ? 'Public route.'
        : `Roles: ${metadata.roles?.join(', ') ?? 'any authenticated role'}. Interfaces: ${metadata.interfaces?.join(', ') ?? 'any authenticated interface'}.`;
      operation.description = [operation.description, access]
        .filter(Boolean)
        .join('\n\n');
    }
  }
  return document;
}
