import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import type { Env } from './env.js';
import { ApiExceptionFilter } from './http/api-exception.filter.js';
import { responseHeaders } from './http/response-headers.js';

/** Everything the server and the API tests must set up in the same way. */
export function configureApp(app: NestExpressApplication, env: Env): void {
  app.disable('x-powered-by');
  app.use(responseHeaders);
  app.useGlobalFilters(new ApiExceptionFilter());
  app.setGlobalPrefix('api/v1');

  const openApi = new DocumentBuilder().setTitle('Parity API').setVersion('1').build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, openApi), {
    useGlobalPrefix: true,
    ui: !env.VERCEL,
  });
}
