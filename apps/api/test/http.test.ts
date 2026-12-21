import { Body, Controller, Get, Logger, Module, Param, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { apiErrorSchema } from '@parity/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { configureApp } from '../src/configure-app.js';
import { loadEnv } from '../src/env.js';
import { ZodPipe } from '../src/http/zod.pipe.js';
import { startTestApi } from './api.js';
import { freePort } from './mongod.js';

const bodySchema = z.object({ address: z.object({ zip: z.string() }) });

@Controller('probe')
class ProbeController {
  @Post()
  echo(@Body(new ZodPipe(bodySchema)) body: z.infer<typeof bodySchema>) {
    return body;
  }

  @Get('upstream')
  upstream() {
    // What an SDK throws when another service rejects our credentials.
    throw Object.assign(new Error('bad key secret detail'), { status: 401, statusCode: 401 });
  }

  @Get('item/:id')
  item(@Param('id') id: string) {
    return { id };
  }

  @Get('crash')
  crash() {
    throw new Error('secret detail');
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('requests and errors', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await NestFactory.create<NestExpressApplication>(ProbeModule);
    configureApp(app, loadEnv({ MONGODB_URI: 'mongodb://unused' }));
    await app.init();
  });

  afterAll(() => app.close());

  function parseError(response: request.Response) {
    const { error } = apiErrorSchema.parse(response.body);
    expect(error.requestId).toBe(response.headers['x-request-id']);
    return error;
  }

  it('passes a valid body through', async () => {
    const body = { address: { zip: '97202' } };
    const response = await request(app.getHttpServer()).post('/api/v1/probe').send(body);
    expect(response.status).toBe(201);
    expect(response.body).toEqual(body);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('names the field that is wrong', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/probe')
      .send({ address: { zip: 1 } });
    expect(response.status).toBe(400);
    const error = parseError(response);
    expect(error.code).toBe('BAD_REQUEST');
    expect(error.issues?.map((issue) => issue.path)).toEqual(['address.zip']);
  });

  it('answers malformed JSON with 400', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/probe')
      .type('json')
      .send('{"address":');
    expect(response.status).toBe(400);
    expect(parseError(response).code).toBe('BAD_REQUEST');
  });

  it('answers a malformed address with 400', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/probe/item/%FF');
    expect(response.status).toBe(400);
    expect(parseError(response).code).toBe('BAD_REQUEST');
  });

  it('answers a body that is too large with 413', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/probe')
      .send({ address: { zip: '9'.repeat(200_000) } });
    expect(response.status).toBe(413);
    expect(parseError(response).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('answers an unknown route with 404', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/nothing');
    expect(response.status).toBe(404);
    expect(parseError(response).code).toBe('NOT_FOUND');
  });

  it.for(['crash', 'upstream'])('logs and hides an unexpected failure: %s', async (path) => {
    const log = vi.spyOn(Logger.prototype, 'error');
    const response = await request(app.getHttpServer()).get(`/api/v1/probe/${path}`);
    expect(response.status).toBe(500);
    expect(parseError(response).code).toBe('INTERNAL_SERVER_ERROR');
    expect(response.text).not.toContain('secret detail');
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining(response.headers['x-request-id'] ?? 'missing'),
      expect.stringContaining('secret detail'),
    );
    log.mockRestore();
  });
});

describe('API documentation', () => {
  it('describes the health endpoint', async () => {
    const app = await startTestApi(`mongodb://127.0.0.1:${await freePort()}/none`);
    try {
      const response = await request(app.getHttpServer()).get('/api/v1/docs-json');
      expect(response.status).toBe(200);
      const { paths } = response.body as { paths: Record<string, unknown> };
      expect(paths).toHaveProperty(['/api/v1/health', 'get', 'responses', '503']);
    } finally {
      await app.close();
    }
  });

  // Vercel leaves the page's assets out of its build, so the page would be blank there.
  it.for([
    [{}, 200],
    [{ VERCEL: '1' }, 404],
  ] as const)('serves the Swagger page with %o: %i', async ([overrides, status]) => {
    const app = await startTestApi(`mongodb://127.0.0.1:${await freePort()}/none`, overrides);
    try {
      expect((await request(app.getHttpServer()).get('/api/v1/docs')).status).toBe(status);
      expect((await request(app.getHttpServer()).get('/api/v1/docs-json')).status).toBe(200);
    } finally {
      await app.close();
    }
  });
});
