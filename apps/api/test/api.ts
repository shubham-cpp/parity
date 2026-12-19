import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

/** The real API on a random port. Close it when done. */
export async function startTestApi(mongoUri: string): Promise<NestExpressApplication> {
  const env = { PORT: 0, MONGODB_URI: mongoUri };
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(env));
  configureApp(app, env);
  await app.listen(0, '127.0.0.1');
  return app;
}
