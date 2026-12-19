import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/env.js';

const MONGODB_URI = 'mongodb://127.0.0.1:27017/parity';

describe('loadEnv', () => {
  it('reads the port as a number and defaults it', () => {
    expect(loadEnv({ MONGODB_URI, PORT: '4000' }).PORT).toBe(4000);
    expect(loadEnv({ MONGODB_URI }).PORT).toBe(3000);
  });

  it('treats an empty variable as unset', () => {
    expect(loadEnv({ MONGODB_URI, PORT: '', HOST: ' ' })).toEqual({ MONGODB_URI, PORT: 3000 });
    expect(() => loadEnv({ MONGODB_URI: '' })).toThrow(/is required/);
  });

  it('names a missing or wrong variable without printing its value', () => {
    expect(() => loadEnv({})).toThrow(/MONGODB_URI/);
    expect(() => loadEnv({ MONGODB_URI: 'postgres://user:hunter2@host' })).toThrow(
      /^(?!.*hunter2)[\s\S]*MONGODB_URI/,
    );
  });
});
