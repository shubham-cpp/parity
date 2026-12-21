import { describe, expect, it } from 'vitest';

import { apiErrorSchema, healthSchema } from './index.js';

describe('healthSchema', () => {
  it('accepts the healthy and unavailable responses', () => {
    expect(healthSchema.safeParse({ status: 'ok', database: 'up' }).success).toBe(true);
    expect(healthSchema.safeParse({ status: 'unavailable', database: 'down' }).success).toBe(true);
  });

  it('rejects a response that contradicts itself', () => {
    expect(healthSchema.safeParse({ status: 'ok', database: 'down' }).success).toBe(false);
  });
});

describe('apiErrorSchema', () => {
  it('requires a request id', () => {
    const error = { code: 'NOT_FOUND', message: 'No such route' };
    expect(apiErrorSchema.safeParse({ error }).success).toBe(false);
    expect(apiErrorSchema.safeParse({ error: { ...error, requestId: 'r1' } }).success).toBe(true);
  });
});
