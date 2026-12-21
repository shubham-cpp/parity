import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { loadEnv } from './env.js';

// Vercel looks for a file named main, app, index or server that imports Nest. Keep this the only one.
async function bootstrap() {
  const env = loadEnv(process.env);
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(env));
  configureApp(app, env);
  app.enableShutdownHooks();
  await (env.HOST ? app.listen(env.PORT, env.HOST) : app.listen(env.PORT));
  Logger.log(`Listening on ${await app.getUrl()}`, 'Server');
}

// Not awaited: on Vercel `listen` never reports back, and waiting for it here would keep this module from loading.
void bootstrap();
