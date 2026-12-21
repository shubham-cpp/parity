import type { DynamicModule, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Carrier } from '@parity/carriers';
import { policyViewSchema, readPolicySchema } from '@parity/contracts';
import type { PolicyView, ReadPolicy } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { expect } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { loadEnv } from '../src/env.js';
import type { Env } from '../src/env.js';
import { TestMongod } from './mongod.js';

/** The real API on a random port. Close it when done. */
export async function startTestApi(
  mongoUri: string,
  overrides: Partial<Env> = {},
  features: Type[] = [],
  carriers?: readonly Carrier[],
): Promise<NestExpressApplication> {
  const env: Env = { ...loadEnv({ MONGODB_URI: mongoUri }), ...overrides };
  const base = AppModule.register(env, carriers);
  const root: DynamicModule = { ...base, imports: [...(base.imports ?? []), ...features] };
  const app = await NestFactory.create<NestExpressApplication>(root);
  configureApp(app, env);
  await app.listen(0, '127.0.0.1');
  return app;
}

/** A MongoDB of its own and the real API on it, for the tests of one file. Stop both when done. */
export async function startTestServer(overrides: Partial<Env> = {}) {
  const mongod = await TestMongod.create();
  await mongod.start();
  const app = await startTestApi(mongod.uri, overrides);
  const database = app.get<Connection>(getConnectionToken());
  const stop = async () => {
    await app.close();
    await mongod.destroy();
  };
  return { mongod, app, database, stop };
}
export type TestServer = Awaited<ReturnType<typeof startTestServer>>;

/** The API refused with this status and this code. */
export function refused(response: request.Response, code: string, status = 409) {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  expect(response.body).toMatchObject({ error: { code } });
}

/**
 * One visitor: keeps the session cookie between requests, as a browser does. A change names the
 * last revision that this visitor saw, as a page does. Write `?revision=` in the path to send
 * another.
 */
export class Visitor {
  private cookie = '';
  private readonly revisions = new Map<string, number>();

  constructor(private readonly app: NestExpressApplication) {}

  static async withDemo(app: NestExpressApplication): Promise<Visitor> {
    const visitor = new Visitor(app);
    await visitor.startDemo().expect(201);
    return visitor;
  }

  /** The same visitor at another server. */
  on(app: NestExpressApplication): Visitor {
    const visitor = new Visitor(app);
    visitor.cookie = this.cookie;
    return visitor;
  }

  startDemo = () => this.send('post', 'demo').on('response', this.keepCookie);
  startFresh = (body: object = {}) =>
    this.send('post', 'demo/fresh').send(body).on('response', this.keepCookie);
  get = (path: string) => this.send('get', path);
  post = (path: string, body: object) => this.send('post', path).send(body);
  patch = (path: string, body: object) => this.send('patch', path).send(body);
  put = (path: string, body: object = {}) => this.send('put', path).send(body);
  /** Without a body, not even an empty one. */
  putNothing = (path: string) => this.send('put', path);
  delete = (path: string) => this.send('delete', path);
  upload = (pdf: Buffer) =>
    this.send('post', 'policies').attach('file', pdf, {
      filename: 'policy.pdf',
      contentType: 'application/pdf',
    });

  async openSample(sampleId: string): Promise<PolicyView> {
    const response = await this.post('policies', { sampleId }).expect(201);
    return policyViewSchema.parse(response.body);
  }

  /** A policy whose values were read. */
  async policy(id: string): Promise<ReadPolicy> {
    return readPolicySchema.parse((await this.get(`policies/${id}`).expect(200)).body);
  }

  read = (id: string) => this.send('post', `policies/${id}/reading`);

  /** Opens a sample and waits for its values, as the web app does. */
  async addSample(sampleId: string): Promise<ReadPolicy> {
    const policy = await this.openSample(sampleId);
    if (policy.state === 'read') return policy;
    return readPolicySchema.parse((await this.read(policy.id).expect(200)).body);
  }

  /** Confirms every value as it was read, except the ones given here. Returns the policy id. */
  async confirmSample(sampleId: string, corrected: Record<string, unknown> = {}): Promise<string> {
    const { id, items } = await this.addSample(sampleId);
    for (const itemId of itemIds) {
      const read = items[itemId].value;
      const value = corrected[itemId] ?? read;
      await this.patch(`policies/${id}`, { itemId, read, value }).expect(200);
    }
    return id;
  }

  private send(method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string) {
    const [, policyId = ''] = /^policies\/([^/?]+)/.exec(path) ?? [];
    const changes = policyId !== '' && !['get', 'post'].includes(method) && !path.includes('?');
    const query = changes ? `?revision=${this.revisions.get(policyId) ?? 0}` : '';
    const test = request(this.app.getHttpServer())[method](`/api/v1/${path}${query}`);
    test.on('response', this.keepRevision);
    return this.cookie ? test.set('Cookie', this.cookie) : test;
  }

  private keepRevision = ({ body }: request.Response) => {
    const { id, policyId = id, revision } = (body ?? {}) as Record<string, unknown>;
    if (typeof policyId === 'string' && typeof revision === 'number') {
      this.revisions.set(policyId, revision);
    }
  };

  private keepCookie = (response: request.Response) => {
    const [cookie] = response.get('Set-Cookie') ?? [];
    if (cookie) this.cookie = cookie.split(';')[0] ?? '';
  };
}
