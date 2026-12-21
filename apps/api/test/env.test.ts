import { describe, expect, it } from 'vitest';

import { loadEnv } from '../src/env.js';

const MONGODB_URI = 'mongodb://127.0.0.1:27017/parity';

describe('loadEnv', () => {
  it('reads the port as a number and defaults it', () => {
    expect(loadEnv({ MONGODB_URI, PORT: '4000' }).PORT).toBe(4000);
    expect(loadEnv({ MONGODB_URI }).PORT).toBe(3000);
  });

  it('treats an empty variable as unset', () => {
    expect(loadEnv({ MONGODB_URI, PORT: '', HOST: ' ', ALLOW_ANY_PDF: '' })).toEqual(
      loadEnv({ MONGODB_URI }),
    );
    expect(() => loadEnv({ MONGODB_URI: '' })).toThrow(/is required/);
  });

  it('accepts a setting for local use only outside Vercel', () => {
    for (const name of ['ALLOW_ANY_PDF', 'INSECURE_COOKIE'] as const) {
      expect(loadEnv({ MONGODB_URI })[name]).toBe(false);
      expect(loadEnv({ MONGODB_URI, VERCEL: '1', [name]: 'false' })[name]).toBe(false);
      expect(loadEnv({ MONGODB_URI, [name]: 'true' })[name]).toBe(true);
      expect(() => loadEnv({ MONGODB_URI, VERCEL: '1', [name]: 'true' })).toThrow(name);
      expect(() => loadEnv({ MONGODB_URI, [name]: 'yes' })).toThrow(name);
    }
  });

  it('names a missing or wrong variable without printing its value', () => {
    expect(() => loadEnv({})).toThrow(/MONGODB_URI/);
    expect(() => loadEnv({ MONGODB_URI: 'postgres://user:hunter2@host' })).toThrow(
      /^(?!.*hunter2)[\s\S]*MONGODB_URI/,
    );
  });
});
