import { securityHeaders } from './security-headers.ts';

// Vercel runs this file at build time. `apiOrigin` is the API project's production address.
const apiOrigin = process.env.API_ORIGIN;
if (!apiOrigin?.startsWith('https://')) {
  throw new Error('Set API_ORIGIN to the https:// address of the API project');
}

// The API project answers only requests that carry this secret, so nobody can go around the limits of this one.
if (!process.env.ORIGIN_SECRET) throw new Error('Set ORIGIN_SECRET, see docs/deploy.md');

// Vercel checks `config` before it runs this file, and rejects a rule when only a part of it is a computed value. That is why whole lists come from functions.
export const config = {
  framework: 'vite',
  buildCommand: 'turbo run build',
  // `/offer/` would otherwise fall through to the agent's page.
  trailingSlash: false,
  headers: headerRules(),
  rewrites: rewriteRules(new URL(apiOrigin).origin),
};

function headerRules() {
  return [
    {
      source: '/(.*)',
      headers: Object.entries(securityHeaders).map(([key, value]) => ({ key, value })),
    },
  ];
}

function rewriteRules(api: string) {
  return [
    {
      src: '^/api/(.*)$',
      dest: `${api}/api/$1`,
      transforms: [
        {
          type: 'request.headers',
          op: 'set',
          target: { key: 'x-origin-secret' },
          // Vercel fills this in on each request, so the secret is not in the build output.
          args: '$ORIGIN_SECRET',
          env: ['ORIGIN_SECRET'],
        },
      ],
    },
    { source: '/offer', destination: '/offer.html' },
    // Everything else that is not a file is a client-side route.
    { source: '/(.*)', destination: '/index.html' },
  ];
}
