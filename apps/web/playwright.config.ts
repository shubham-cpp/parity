import { defineConfig, devices } from '@playwright/test';

// Separate ports and data, so the tests can run while `pnpm dev` is open. A second checkout can run
// them at the same time with `E2E_PORT=4200`, which uses the two ports after it as well.
const webPort = Number(process.env.E2E_PORT ?? 4173);
const apiPort = webPort + 1;
const mongoPort = webPort + 2;
const gracefulShutdown = { signal: 'SIGTERM', timeout: 10_000 } as const;

export default defineConfig({
  // The longest path checks accessibility in a dozen states, which takes a while on a busy computer.
  timeout: 60_000,
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://127.0.0.1:${webPort}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: `mkdir -p .data && exec mongod --dbpath .data --port ${mongoPort} --bind_ip 127.0.0.1`,
      port: mongoPort,
      gracefulShutdown,
    },
    {
      command: 'exec node ../api/dist/main.js',
      url: `http://127.0.0.1:${apiPort}/api/v1/health`,
      env: {
        PORT: String(apiPort),
        // Tests never call the live model, even when the shell has a key.
        OPENROUTER_API_KEY: '',
        INSECURE_COOKIE: 'true',
        WORKSPACES_PER_HOUR: '100000',
        MONGODB_URI: `mongodb://127.0.0.1:${mongoPort}/parity-e2e`,
      },
      gracefulShutdown,
    },
    {
      command: `exec node_modules/.bin/vite preview --port ${webPort}`,
      port: webPort,
      env: { API_ORIGIN: `http://127.0.0.1:${apiPort}` },
      gracefulShutdown,
    },
  ],
});
