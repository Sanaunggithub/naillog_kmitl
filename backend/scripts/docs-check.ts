import { VersioningType } from '@nestjs/common';
import { NestApplication, NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { createOpenApiDocument } from '../src/openapi/openapi';
import { checkRoutes, RegisteredRoute } from '../src/openapi/route-check';

interface ExpressRoute {
  path: string | string[];
  methods: Record<string, boolean>;
}

interface ExpressLayer {
  route?: ExpressRoute;
}

interface ExpressRouter {
  router?: { stack: ExpressLayer[] };
}

async function main(): Promise<void> {
  const app = await NestFactory.create<NestApplication>(AppModule, {
    logger: false,
    bodyParser: false,
    abortOnError: false,
  });
  try {
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.registerModules();
    await app.registerRouter();
    const express = app.getHttpAdapter().getInstance<ExpressRouter>();
    const layers = express.router?.stack;
    if (!layers) throw new Error('Express router stack is unavailable');
    const routes: RegisteredRoute[] = [];
    for (const layer of layers) {
      if (!layer.route) continue;
      const paths = Array.isArray(layer.route.path)
        ? layer.route.path
        : [layer.route.path];
      for (const routePath of paths) {
        for (const [method, enabled] of Object.entries(layer.route.methods)) {
          if (!enabled) continue;
          routes.push({ method, path: routePath });
        }
      }
    }
    const count = routes.length;
    if (!count) throw new Error('No registered HTTP routes found');
    const findings = checkRoutes(routes, createOpenApiDocument(app));
    if (findings.length) {
      for (const finding of findings) console.error(finding);
      console.error(
        `Found ${findings.length} documentation issue(s) across ${count} routes.`,
      );
      process.exitCode = 1;
    } else {
      console.log(
        `All ${count} registered routes have OpenAPI summaries, success responses and access descriptions.`,
      );
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error('OpenAPI route check failed:', error);
  process.exitCode = 1;
});
