import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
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
    return new TestMongod(await freePort(), await mkdtemp(join(tmpdir(), 'parity-mongod-')));
  }

  get uri(): string {
    return `mongodb://127.0.0.1:${this.port}/parity-test`;
  }

  async start(): Promise<void> {
    const args = ['--dbpath', this.dataDir, '--port', String(this.port), '--bind_ip', '127.0.0.1'];
    const child = spawn('mongod', args, { stdio: ['ignore', 'pipe', 'inherit'] });
    this.process = child;
    await new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) => {
        reject(new Error(`mongod exited early with code ${code ?? 'none'}`));
      });
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        if (chunk.includes('Waiting for connections')) resolve();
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
    if (child?.exitCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit');
    }
  }

  async destroy(): Promise<void> {
    await this.stop();
    await rm(this.dataDir, { recursive: true, force: true });
  }
}
