import { securityHeaders } from './security-headers.ts';

// Vercel runs this file at build time. `apiOrigin` is the API project's production address.
const apiOrigin = process.env.API_ORIGIN;
if (!apiOrigin?.startsWith('https://')) {
  throw new Error('Set API_ORIGIN to the https:// address of the API project');
}

// Before that, Vercel checks `config` without running it, and rejects a rule when only a part of it is a
// computed value. That is why whole lists come from functions.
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
    { source: '/api/:path*', destination: `${api}/api/:path*` },
    { source: '/offer', destination: '/offer.html' },
    // Everything else that is not a file is a client-side route.
    { source: '/(.*)', destination: '/index.html' },
  ];
}
