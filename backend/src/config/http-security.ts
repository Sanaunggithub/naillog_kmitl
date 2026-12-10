import helmet from 'helmet';
import type { NestExpressApplication } from '@nestjs/platform-express';

export function configureHttpSecurity(
  app: NestExpressApplication,
  trustProxy: string,
): void {
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy === 'false' ? false : Number(trustProxy));
  app.use(helmet());
}
