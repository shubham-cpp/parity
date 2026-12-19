import { spawn, type ChildProcess } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

/** Below the range the system gives to outgoing connections, so nothing else takes it meanwhile. */
export async function freePort(): Promise<number> {
  // Each test worker has its own range, so two workers cannot pick the same port.
  const worker = Number(process.env.VITEST_POOL_ID ?? 0) % 24;
  const port = 20_000 + worker * 500 + randomInt(500);
  const server = createServer();
  try {
    await once(server.listen(port, '127.0.0.1'), 'listening');
  } catch {
    return freePort();
  }
  server.close();
  await once(server, 'close');
  return port;
}

/** A throwaway `mongod` from the Nix shell that tests can stop, pause and start again. */
export class TestMongod {
  private process: ChildProcess | undefined;

  private constructor(
    private readonly port: number,
    private readonly dataDir: string,
  ) {}

  static async create(): Promise<TestMongod> {
    // Not the system's temporary folder: that is often a small RAM disk, and mongod needs space.
    const parent = resolve(import.meta.dirname, '../.data');
    await mkdir(parent, { recursive: true });
    return new TestMongod(await freePort(), await mkdtemp(`${parent}/test-`));
  }

  get uri(): string {
    return `mongodb://127.0.0.1:${this.port}/parity-test`;
  }

  async start(): Promise<void> {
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
