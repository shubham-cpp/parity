import { beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('API_ORIGIN', 'https://api.example.test');
  vi.stubEnv('ORIGIN_SECRET', 'a-secret');
});

it('sends the security headers with every page', async () => {
  const { config } = await import('./vercel.ts');

  const everyPage = config.headers.find(({ source }) => source === '/(.*)');
  const headers = new Map(everyPage?.headers.map(({ key, value }) => [key, value]));
  expect(headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(headers.has('Referrer-Policy')).toBe(true);
});

it('opens the client’s own page before the rule for every other address', async () => {
  const { config } = await import('./vercel.ts');
  expect(config.rewrites.map(({ source, src }) => source ?? src)).toEqual([
    '^/api/(.*)$',
    '/offer',
    '/(.*)',
  ]);
  expect(config.rewrites[1]?.destination).toBe('/offer.html');
});

it('marks the calls to the API with the secret, without writing its value down', async () => {
  const { config } = await import('./vercel.ts');
  expect(config.rewrites[0]?.dest).toBe('https://api.example.test/api/$1');
  expect(config.rewrites[0]?.transforms?.[0]).toMatchObject({
    target: { key: 'x-origin-secret' },
    args: '$ORIGIN_SECRET',
  });
  expect(JSON.stringify(config)).not.toContain('a-secret');
});

it('does not build without the secret', async () => {
  vi.stubEnv('ORIGIN_SECRET', '');
  await expect(import('./vercel.ts')).rejects.toThrow('ORIGIN_SECRET');
});
