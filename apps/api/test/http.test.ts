import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { apiErrorSchema } from '@parity/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { configureApp } from '../src/configure-app.js';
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
    configureApp(app, { PORT: 0, MONGODB_URI: 'mongodb://unused' });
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

  it('answers an unknown route with 404', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/nothing');
    expect(response.status).toBe(404);
    expect(parseError(response).code).toBe('NOT_FOUND');
  });

  it('hides the cause of an unexpected failure', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/probe/crash');
    expect(response.status).toBe(500);
    expect(parseError(response).code).toBe('INTERNAL_SERVER_ERROR');
    expect(response.text).not.toContain('secret detail');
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
});
