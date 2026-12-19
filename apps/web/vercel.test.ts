import { expect, it, vi } from 'vitest';

it('sends the security headers with every page', async () => {
  vi.stubEnv('API_ORIGIN', 'https://api.example.test');
  const { config } = await import('./vercel.ts');

  const everyPage = config.headers.find(({ source }) => source === '/(.*)');
  const headers = new Map(everyPage?.headers.map(({ key, value }) => [key, value]));
  expect(headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  expect(headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(headers.has('Referrer-Policy')).toBe(true);
});

it('opens the client’s own page before the rule for every other address', async () => {
  vi.stubEnv('API_ORIGIN', 'https://api.example.test');
  const { config } = await import('./vercel.ts');
  expect(config.rewrites.map(({ source }) => source)).toEqual(['/api/:path*', '/offer', '/(.*)']);
  expect(config.rewrites[1]?.destination).toBe('/offer.html');
});
