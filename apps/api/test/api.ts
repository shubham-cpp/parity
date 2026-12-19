import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { DynamicModule, Type } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { Env } from '../src/env.js';

/** The real API on a random port. Close it when done. */
export async function startTestApi(
  mongoUri: string,
  overrides: Partial<Env> = {},
  features: Type[] = [],
): Promise<NestExpressApplication> {
  const env: Env = { PORT: 0, MONGODB_URI: mongoUri, ...overrides };
  const base = AppModule.register(env);
  const root: DynamicModule = { ...base, imports: [...(base.imports ?? []), ...features] };
  const app = await NestFactory.create<NestExpressApplication>(root);
  configureApp(app, env);
  await app.listen(0, '127.0.0.1');
  return app;
}
