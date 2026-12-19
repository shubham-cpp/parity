import { beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('API_ORIGIN', 'https://api.example.test');
  vi.stubEnv('ORIGIN_SECRET', 'a-secret');
});

async function rules() {
  const { config } = await import('./vercel.ts');
  return config.routes;
}

it('sends the security headers with every page', async () => {
  const [everyPage] = await rules();
  expect(everyPage).toMatchObject({ src: '^/(.*)$', continue: true });

  const headers = new Map(Object.entries(everyPage?.headers ?? {}));
  expect(headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(headers.has('Referrer-Policy')).toBe(true);
});

it.each([
  ['/api/v1/health', 'https://api.example.test/api/$1'],
  ['/offer', '/offer.html'],
  ['/offer/', undefined],
  ['/clients/1', '/index.html'],
])('sends %s to %s', async (path, destination) => {
  const rule = (await rules()).find(
    ({ src, continue: goesOn }) => src && !goesOn && new RegExp(src).test(path),
  );
  expect(rule?.dest).toBe(destination);
  if (!destination) expect(rule).toMatchObject({ status: 308, headers: { Location: '/offer' } });
});

it('looks for a file before it sends an address to a page', async () => {
  const list = await rules();
  const files = list.findIndex(({ handle }) => handle === 'filesystem');
  const pages = list.findIndex(({ dest }) => dest?.endsWith('.html'));
  expect(files).toBeGreaterThan(0);
  expect(files).toBeLessThan(pages);
});

it('marks the calls to the API with the secret, without writing its value down', async () => {
  const list = await rules();
  expect(list.find(({ transforms }) => transforms)?.transforms?.[0]).toMatchObject({
    target: { key: 'x-origin-secret' },
    args: '$ORIGIN_SECRET',
  });
  expect(JSON.stringify(list)).not.toContain('a-secret');
});

it('does not build without the secret', async () => {
  vi.stubEnv('ORIGIN_SECRET', '');
  await expect(import('./vercel.ts')).rejects.toThrow('ORIGIN_SECRET');
});
