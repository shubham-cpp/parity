import { Controller, Get, Inject, Module } from '@nestjs/common';
import { getConnectionToken, getModelToken, InjectModel, MongooseModule } from '@nestjs/mongoose';
import { apiErrorSchema } from '@parity/contracts';
import { Schema } from 'mongoose';
import type { Connection, Model } from 'mongoose';
import request from 'supertest';
import { expect, it, vi } from 'vitest';

import { Database } from '../src/database/database.js';
import { ENV } from '../src/env.js';
import type { Env } from '../src/env.js';
import { startTestApi } from './api.js';
import { TestMongod } from './mongod.js';

/** Stands in for any later feature that reads the database. */
@Controller('notes')
class NotesController {
  constructor(
    private readonly database: Database,
    @InjectModel('Note') private readonly notes: Model<unknown>,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  async count() {
    await this.database.ready();
    return { count: await this.notes.countDocuments(), port: this.env.PORT };
  }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: 'Note', schema: new Schema({}) }])],
  controllers: [NotesController],
})
class NotesModule {}

/** Vercel's own request context, so that attachDatabasePool does its real work. */
function stubVercelRequest() {
  const waitUntil = vi.fn();
  vi.stubEnv('VERCEL_URL', 'parity.test');
  vi.stubEnv('VERCEL_REGION', 'iad1');
  vi.stubGlobal(Symbol.for('@vercel/request-context'), {
    get: () => ({ waitUntil }),
  });
  return waitUntil;
}

it('asks Vercel to wait for idle connections when the first connection succeeds', async ({
  onTestFinished,
}) => {
  const waitUntil = stubVercelRequest();
  const mongod = await TestMongod.create();
  onTestFinished(() => mongod.destroy());
  await mongod.start();
  const app = await startTestApi(mongod.uri, { VERCEL: '1' }, [NotesModule]);
  onTestFinished(() => app.close());

  const response = await request(app.getHttpServer()).get('/api/v1/notes');
  expect(response.status).toBe(200);
  expect(waitUntil).toHaveBeenCalled();
});

it('gives database routes a quick 503 while down, then recovers without a health check', async ({
  onTestFinished,
}) => {
  const waitUntil = stubVercelRequest();
  const mongod = await TestMongod.create();
  onTestFinished(() => mongod.destroy());
  const app = await startTestApi(mongod.uri, { VERCEL: '1' }, [NotesModule]);
  onTestFinished(() => app.close());
  const getNotes = () => request(app.getHttpServer()).get('/api/v1/notes');

  const startedAt = Date.now();
  const down = await getNotes();
  expect(Date.now() - startedAt).toBeLessThan(6_000);
  expect(down.status).toBe(503);
  const { error } = apiErrorSchema.parse(down.body);
  expect(error.code).toBe('SERVICE_UNAVAILABLE');
  expect(error.message).toContain('try again');
  expect(waitUntil).not.toHaveBeenCalled();

  await mongod.start();
  const up = await getNotes();
  expect(up.status).toBe(200);
  expect(up.body).toEqual({ count: 0, port: 3000 });
  // The reconnect made a new client. Vercel must wait for that one's idle connections too.
  expect(waitUntil).toHaveBeenCalled();
});

it('waits for a slow first connection and for slow indexes, one after the other', async ({
  onTestFinished,
}) => {
  const mongod = await TestMongod.create();
  onTestFinished(() => mongod.destroy());
  await mongod.start();
  const app = await startTestApi(mongod.uri, {}, [NotesModule]);
  onTestFinished(() => app.close());
  vi.spyOn(app.get<Model<unknown>>(getModelToken('Note')), 'createIndexes').mockImplementation(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, 4_500);
      }),
  );
  // Delayed here, not by starting MongoDB late: a busy computer can take seconds to start it.
  const connection = app.get<Connection>(getConnectionToken());
  const connected = connection.asPromise();
  vi.spyOn(connection, 'asPromise').mockImplementation(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 1_500);
    });
    return connected;
  });
  const response = await request(app.getHttpServer()).get('/api/v1/notes');
  expect(response.status).toBe(200);
}, 20_000);

it('gives up on indexes that never end, before the web app does', async ({ onTestFinished }) => {
  const mongod = await TestMongod.create();
  onTestFinished(() => mongod.destroy());
  await mongod.start();
  const app = await startTestApi(mongod.uri, {}, [NotesModule]);
  onTestFinished(() => app.close());
  const notes = app.get<Model<unknown>>(getModelToken('Note'));
  vi.spyOn(notes, 'createIndexes').mockReturnValue(new Promise<never>(() => {}));
  const startedAt = Date.now();
  expect((await request(app.getHttpServer()).get('/api/v1/health')).status).toBe(503);
  expect(Date.now() - startedAt).toBeLessThan(14_000);
}, 20_000);

it('lets no request store anything before the indexes are made', async ({ onTestFinished }) => {
  const mongod = await TestMongod.create();
  onTestFinished(() => mongod.destroy());
  await mongod.start();
  const app = await startTestApi(mongod.uri, {}, [NotesModule]);
  onTestFinished(() => app.close());
  let made = false;
  vi.spyOn(app.get<Model<unknown>>(getModelToken('Note')), 'createIndexes')
    .mockRejectedValueOnce(new Error('no rights'))
    .mockImplementation(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
      made = true;
    });
  const getNotes = () => request(app.getHttpServer()).get('/api/v1/notes');
  expect((await getNotes()).status).toBe(503);
  expect((await getNotes()).status).toBe(200);
  expect(made).toBe(true);
});
