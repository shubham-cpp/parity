import { Controller, Get, Inject, Module } from '@nestjs/common';
import { InjectModel, MongooseModule } from '@nestjs/mongoose';
import { apiErrorSchema } from '@parity/contracts';
import { Schema, type Model } from 'mongoose';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { Database } from '../src/database/database.js';
import { ENV, type Env } from '../src/env.js';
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

it('gives database routes a quick 503 while down, then recovers without a health check', async ({
  onTestFinished,
}) => {
  // Vercel's own request context, so that attachDatabasePool does its real work.
  const waitUntil = vi.fn();
  vi.stubEnv('VERCEL_URL', 'parity.test');
  vi.stubEnv('VERCEL_REGION', 'iad1');
  vi.stubGlobal(Symbol.for('@vercel/request-context'), {
    get: () => ({ waitUntil }),
  });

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
  expect(up.body).toEqual({ count: 0, port: 0 });
  // The reconnect made a new client. Vercel must wait for that one's idle connections too.
  expect(waitUntil).toHaveBeenCalled();
});
