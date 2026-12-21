import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { Server } from 'node:net';
import { resolve } from 'node:path';

/**
 * A port that this process never gets again, and no other one either, such as a second run of the
 * tests. Each port has a neighbour below it, which stays taken until this process ends and says so.
 * All are below the range the system gives to outgoing connections.
 */
export async function freePort(): Promise<number> {
  for (let tries = 0; tries < 1000; tries++) {
    const sign = 20_000 + 2 * randomInt(6_000);
    const server = await listen(sign);
    if (!server) continue;
    server.unref(); // does not keep the process alive
    const test = await listen(sign + 1);
    if (!test) continue; // something else has it
    test.close();
    await once(test, 'close');
    return sign + 1;
  }
  throw new Error('No port is free');
}

async function listen(port: number): Promise<Server | null> {
  const server = createServer();
  try {
    await once(server.listen(port, '127.0.0.1'), 'listening');
    return server;
  } catch {
    return null;
  }
}

/** A throwaway `mongod` from the Nix shell that tests can stop, pause and start again. */
export class TestMongod {
  private process: ChildProcess | undefined;
  /** Somebody knows the address, so the port has to stay. */
  private isKnown = false;

  private constructor(
    private port: number,
    private readonly dataDir: string,
  ) {}

  static async create(): Promise<TestMongod> {
    // Not the system's temporary folder: that is often a small RAM disk, and mongod needs space.
    const parent = resolve(import.meta.dirname, '../.data');
    await mkdir(parent, { recursive: true });
    return new TestMongod(await freePort(), await mkdtemp(`${parent}/test-`));
  }

  get uri(): string {
    this.isKnown = true;
    return `mongodb://127.0.0.1:${this.port}/parity-test`;
  }

  /** If it ends early, something that asks nobody may have taken the port, so it tries others. */
  async start(): Promise<void> {
    for (let triesLeft = 4; ; triesLeft--) {
      try {
        await this.run();
        return;
      } catch (error) {
        if (this.isKnown || triesLeft === 0) throw error;
        console.warn(`Trying another port than ${this.port}:`, error);
        this.port = await freePort();
      }
    }
  }

  private async run(): Promise<void> {
    const args = ['--dbpath', this.dataDir, '--port', String(this.port), '--bind_ip', '127.0.0.1'];
    const child = spawn('mongod', args, { stdio: ['ignore', 'pipe', 'inherit'] });
    this.process = child;
    await new Promise<void>((ready, reject) => {
      child.once('error', reject);
      child.once('exit', (code, signal) => {
        reject(new Error(`mongod exited early (${code ?? signal ?? 'unknown'})`));
      });
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        if (chunk.includes('Waiting for connections')) ready();
      });
    });
  }

  /** Keeps the port open but stops answering, like a hung server. */
  pause(): void {
    this.process?.kill('SIGSTOP');
  }

  resume(): void {
    this.process?.kill('SIGCONT');
  }

  async stop(): Promise<void> {
    const child = this.process;
    this.process = undefined;
    // A process killed by a signal has a signalCode and no exitCode.
    if (child?.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit');
    }
  }

  async destroy(): Promise<void> {
    await this.stop();
    await rm(this.dataDir, { recursive: true, force: true });
  }
}
