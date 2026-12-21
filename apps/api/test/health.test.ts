import { Logger } from '@nestjs/common';
import { healthSchema } from '@parity/contracts';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { TestContext } from 'vitest';

import { startTestApi } from './api.js';
import { TestMongod } from './mongod.js';

const up = { status: 'ok', database: 'up' };
const down = { status: 'unavailable', database: 'down' };

async function createMongod({ onTestFinished }: TestContext) {
  const mongod = await TestMongod.create();
  onTestFinished(() => mongod.destroy());
  return mongod;
}

async function startApi(mongod: TestMongod, { onTestFinished }: TestContext) {
  const app = await startTestApi(mongod.uri);
  onTestFinished(() => app.close());

  return async function expectHealth(status: number, body: object, within = 6_000) {
    const startedAt = Date.now();
    const response = await request(app.getHttpServer()).get('/api/v1/health');
    expect(healthSchema.parse(response.body)).toEqual(body);
    expect(response.status).toBe(status);
    expect(Date.now() - startedAt).toBeLessThan(within);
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
    const warn = vi.spyOn(Logger.prototype, 'warn');
    mongod.pause();
    try {
      // Our own limit of 5 s must end the wait. Without it the driver gives up after about 13 s, so
      // 10 s tells the two apart and leaves a busy computer time to deliver the reply.
      await expectHealth(503, down, 10_000);
      expect(warn).toHaveBeenCalledWith('Database is not ready: No reply within 5000 ms');
    } finally {
      mongod.resume();
    }
  });
});
