// Starts MongoDB, the API and the web app, and stops all of them together.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

process.chdir(resolve(import.meta.dirname, '..'));
// With `E2E_PORT=4200`, the web app, the API and MongoDB take 4200 to 4202, as in the browser tests.
// So two checkouts can run at once. Without it they take their usual ports.
const first = process.env.E2E_PORT && Number(process.env.E2E_PORT);
const ports = first
  ? { web: first, api: first + 1, mongo: first + 2 }
  : { web: 5173, api: process.env.PORT ?? 3000, mongo: 27017 };
process.env.PORT = String(ports.api);
const own = {
  API_ORIGIN: `http://127.0.0.1:${ports.api}`,
  MONGODB_URI: `mongodb://127.0.0.1:${ports.mongo}/parity`,
};
// A checkout with its own ports must not use what .env.local says for the usual ones.
for (const [name, value] of Object.entries(own)) {
  if (first) process.env[name] = value;
  else process.env[name] ??= value;
}
// Plain http, so some browsers would drop a `Secure` cookie.
process.env.INSECURE_COOKIE ??= 'true';
// Keep the API off the network. Vite is limited the same way in its own config.
process.env.HOST = '127.0.0.1';

// Compiled packages the API imports. A change in one rebuilds it and restarts the API.
const watchedPackages = ['coverage', 'carriers', 'contracts', 'reading', 'samples'];

const root = process.cwd();
const tsc = `${root}/node_modules/.bin/tsc`;
const watch = ['-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput'];
const mongoLog = '.data/mongod.log';

mkdirSync('.data/mongo', { recursive: true });

// The API runs from compiled output, so build it once before watching.
const build = spawnSync('pnpm', ['exec', 'turbo', 'run', 'build', '--filter=@parity/api'], {
  stdio: 'inherit',
});
if (build.status !== 0) process.exit(build.status ?? 1);

const children = new Map();
let stopping = false;

function start(name, command, args, cwd = '.') {
  // Own process group: Ctrl-C reaches only this script, which then stops everything in order.
  const child = spawn(command, args, {
    cwd,
    stdio: ['ignore', 'inherit', 'inherit'],
    detached: true,
  });
  children.set(name, child);
  child.once('error', (error) => {
    finished(name, error.message);
  });
  child.once('exit', (code, signal) => {
    finished(name, `exit ${code ?? signal}`);
  });
}

function finished(name, reason) {
  if (!children.delete(name)) return;
  if (!stopping) {
    console.error(`\n${name} stopped (${reason}).${name === 'mongod' ? ` See ${mongoLog}.` : ''}`);
    process.exitCode = 1;
    stop();
  }
}

function signalAll(signal) {
  for (const { pid } of children.values()) {
    try {
      if (pid) process.kill(-pid, signal);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
}

function stop() {
  if (stopping) return;
  stopping = true;
  signalAll('SIGTERM');
  setTimeout(() => {
    signalAll('SIGKILL');
  }, 10_000).unref();
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, stop);

const mongoArgs = ['--dbpath', '.data/mongo', '--bind_ip', '127.0.0.1', '--port', `${ports.mongo}`];
start('mongod', 'mongod', [...mongoArgs, '--logpath', mongoLog]);
for (const name of watchedPackages) start(name, tsc, watch, `packages/${name}`);
start('api build', tsc, watch, 'apps/api');
start('api', 'node', ['--watch', '--enable-source-maps', 'dist/main.js'], 'apps/api');
start('web', `${root}/apps/web/node_modules/.bin/vite`, ['--port', `${ports.web}`], 'apps/web');
