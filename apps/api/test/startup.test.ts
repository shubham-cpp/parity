import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { connectOptions } from '../src/database/database.js';
import { freePort } from './mongod.js';

const password = 'not-for-the-log';

// Runs the built server, because only a real process can die from an unhandled rejection.
describe.concurrent('a server started without its database', () => {
  it.for<[string, () => string | Promise<string>, string]>([
    ['refuses connections', async () => `127.0.0.1:${await freePort()}`, 'mongodb'],
    ['has no DNS record', () => 'nothing.invalid', 'mongodb+srv'],
  ])('keeps running when the host %s', async ([, host, scheme], { onTestFinished }) => {
    const port = await freePort();
    const server = spawn(process.execPath, ['dist/main.js'], {
      cwd: resolve(import.meta.dirname, '..'),
      env: {
        HOST: '127.0.0.1',
        PORT: String(port),
        MONGODB_URI: `${scheme}://user:${password}@${await host()}/parity`,
      },
    });
    onTestFinished(async () => {
      if (server.exitCode === null && server.kill('SIGTERM')) await once(server, 'exit');
    });
    let log = '';
    for (const stream of [server.stdout, server.stderr]) {
      stream.setEncoding('utf8').on('data', (chunk: string) => (log += chunk));
    }

    // No request may arrive before the first connection attempt has failed.
    await sleep(connectOptions.serverSelectionTimeoutMS + 2_000);
    expect(server.exitCode, log).toBeNull();
    expect(log).toContain('Database connection failed');

    const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
    expect(response.status).toBe(503);
    expect(log).not.toContain(password);
  });
});
