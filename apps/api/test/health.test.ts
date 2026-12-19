import { healthSchema } from '@parity/contracts';
import request from 'supertest';
import { describe, expect, it, type TestContext } from 'vitest';
import { createApp } from '../src/app.js';
import { TestMongod } from './mongod.js';

const up = { status: 'ok', database: 'up' };
const down = { status: 'unavailable', database: 'down' };

async function createMongod({ onTestFinished }: TestContext) {
  const mongod = await TestMongod.create();
  onTestFinished(() => mongod.destroy());
  return mongod;
}

async function startApi(mongod: TestMongod, { onTestFinished }: TestContext) {
  const app = await createApp({ PORT: 0, MONGODB_URI: mongod.uri });
  onTestFinished(() => app.close());
  await app.listen(0, '127.0.0.1');

  return async function expectHealth(status: number, body: object) {
    const startedAt = Date.now();
    const response = await request(app.getHttpServer()).get('/api/v1/health');
    expect(healthSchema.parse(response.body)).toEqual(body);
    expect(response.status).toBe(status);
    expect(Date.now() - startedAt).toBeLessThan(6_000);
  };
}

// Each test waits on real timeouts with its own database, so they run side by side.
describe.concurrent('GET /api/v1/health', () => {
  it('is healthy when the database answers', async (context) => {
    const mongod = await createMongod(context);
    await mongod.start();
    const expectHealth = await startApi(mongod, context);
    await expectHealth(200, up);
  });

  it('starts without a database, reports it, and recovers when it appears', async (context) => {
    const mongod = await createMongod(context);
    const expectHealth = await startApi(mongod, context);
    await expectHealth(503, down);
    await mongod.start();
    await expectHealth(200, up);
  });

  it('reports a database that stops, and recovers when it returns', async (context) => {
    const mongod = await createMongod(context);
    await mongod.start();
    const expectHealth = await startApi(mongod, context);
    await expectHealth(200, up);
    await mongod.stop();
    await expectHealth(503, down);
    await mongod.start();
    await expectHealth(200, up);
  });

  it('does not hang when the database stops answering', async (context) => {
    const mongod = await createMongod(context);
    await mongod.start();
    const expectHealth = await startApi(mongod, context);
    await expectHealth(200, up);
    mongod.pause();
    try {
      await expectHealth(503, down);
    } finally {
      mongod.resume();
    }
  });
});
