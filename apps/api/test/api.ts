import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { DynamicModule, Type } from '@nestjs/common';
import { policyViewSchema, type PolicyView } from '@parity/contracts';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { loadEnv, type Env } from '../src/env.js';

/** The real API on a random port. Close it when done. */
export async function startTestApi(
  mongoUri: string,
  overrides: Partial<Env> = {},
  features: Type[] = [],
): Promise<NestExpressApplication> {
  const env: Env = { ...loadEnv({ MONGODB_URI: mongoUri }), ...overrides };
  const base = AppModule.register(env);
  const root: DynamicModule = { ...base, imports: [...(base.imports ?? []), ...features] };
  const app = await NestFactory.create<NestExpressApplication>(root);
  configureApp(app, env);
  await app.listen(0, '127.0.0.1');
  return app;
}

/** One visitor: keeps the session cookie between requests, as a browser does. */
export class Visitor {
  private cookie = '';

  constructor(private readonly app: NestExpressApplication) {}

  static async withDemo(app: NestExpressApplication): Promise<Visitor> {
    const visitor = new Visitor(app);
    await visitor.startDemo().expect(201);
    return visitor;
  }

  startDemo = () => this.send('post', 'demo').on('response', this.keepCookie);
  get = (path: string) => this.send('get', path);
  post = (path: string, body: object) => this.send('post', path).send(body);
  patch = (path: string, body: object) => this.send('patch', path).send(body);
  upload = (pdf: Buffer) =>
    this.send('post', 'policies').attach('file', pdf, {
      filename: 'policy.pdf',
      contentType: 'application/pdf',
    });

  async addSample(sampleId: string): Promise<PolicyView> {
    const response = await this.post('policies', { sampleId }).expect(201);
    return policyViewSchema.parse(response.body);
  }

  private send(method: 'get' | 'post' | 'patch', path: string) {
    const test = request(this.app.getHttpServer())[method](`/api/v1/${path}`);
    return this.cookie ? test.set('Cookie', this.cookie) : test;
  }

  private keepCookie = (response: request.Response) => {
    const [cookie] = response.get('Set-Cookie') ?? [];
    if (cookie) this.cookie = cookie.split(';')[0] ?? '';
  };
}
