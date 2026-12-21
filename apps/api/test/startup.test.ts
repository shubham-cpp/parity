import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { describe, expect, it, vi } from 'vitest';

import { freePort } from './mongod.js';

const password = 'not-for-the-log';

// Runs the built server, because only a real process can die from an unhandled rejection.
describe.concurrent('a server started without its database', () => {
  it.for<[string, () => string | Promise<string>, string]>([
    ['refuses connections', async () => `127.0.0.1:${await freePort()}`, 'mongodb'],
    ['has no DNS record', () => 'nothing.invalid', 'mongodb+srv'],
  ])('keeps running when the host %s', async ([, host, scheme], { onTestFinished }) => {
    const server = spawn(process.execPath, ['dist/main.js'], {
      cwd: resolve(import.meta.dirname, '..'),
      env: {
        HOST: '127.0.0.1',
        PORT: '0',
        NO_COLOR: '1',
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
    const failed = 'Database connection failed';
    await vi.waitUntil(() => log.includes(failed) || server.exitCode !== null, 20_000);
    await sleep(500);
    expect(server.exitCode, log).toBeNull();
    expect(log).toContain(failed);

    const url = /Listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(log)?.[1];
    const response = await fetch(`${url}/api/v1/health`);
    expect(response.status).toBe(503);
    expect(log).not.toContain(password);
  });
});

// Vercel replaces `listen` with a function that only remembers the server and never reports "listening". It
// then waits for the module to load, so a top-level `await` of `listen` in main.ts would hang every request.
it('finishes loading on Vercel, where listen never reports back', async ({ onTestFinished }) => {
  const script = `
    import http from 'node:http';
    const { listen } = http.Server.prototype;
    const captured = new Promise((resolve) => {
      http.Server.prototype.listen = function () {
        http.Server.prototype.listen = listen;
        resolve(this);
        return this;
      };
    });
    await import('./dist/main.js');
    const server = await captured;
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1/health');
    console.log('Answered ' + response.status);
    process.exit(0);
  `;
  const server = spawn(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: resolve(import.meta.dirname, '..'),
    env: {
      VERCEL: '1',
      NO_COLOR: '1',
      MONGODB_URI: `mongodb://127.0.0.1:${await freePort()}/parity`,
    },
  });
  onTestFinished(() => void server.kill('SIGKILL'));
  let log = '';
  for (const stream of [server.stdout, server.stderr]) {
    stream.setEncoding('utf8').on('data', (chunk: string) => (log += chunk));
  }
  await once(server, 'close');
  expect(log).toContain('Answered 503');
});
