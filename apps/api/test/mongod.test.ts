import { once } from 'node:events';
import { createServer } from 'node:net';
import { expect, it, vi } from 'vitest';
import { freePort, TestMongod } from './mongod.js';

it('never gives out the same port twice', async () => {
  // All at once, as the files of a test run do.
  const ports = await Promise.all(Array.from({ length: 120 }, freePort));
  expect(new Set(ports).size).toBe(ports.length);
});

it('starts on another port when something took the first one', async ({ onTestFinished }) => {
  const mongod = await TestMongod.create();
  onTestFinished(() => mongod.destroy());
  const taker = createServer();
  await once(taker.listen(Reflect.get(mongod, 'port') as number, '127.0.0.1'), 'listening');
  onTestFinished(() => void taker.close());
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await mongod.start();
  expect(Reflect.get(mongod, 'port')).not.toBe((taker.address() as { port: number }).port);
});
