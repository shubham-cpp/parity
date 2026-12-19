import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import type { Env } from './env.js';
import { ApiExceptionFilter } from './http/api-exception.filter.js';
import { responseHeaders } from './http/response-headers.js';

/** Builds the application. Shared by the server and the API tests. */
export async function createApp(env: Env): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(env));
  configureApp(app);
  return app;
}

export function configureApp(app: NestExpressApplication): void {
  app.disable('x-powered-by');
  app.use(responseHeaders);
  app.useGlobalFilters(new ApiExceptionFilter());
  app.setGlobalPrefix('api/v1');

  const openApi = new DocumentBuilder().setTitle('Parity API').setVersion('1').build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, openApi), {
    useGlobalPrefix: true,
  });
}
