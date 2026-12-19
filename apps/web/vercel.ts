import { securityHeaders } from './security-headers.ts';

// Vercel runs this file at build time. `apiOrigin` is the API project's production address.
const apiOrigin = process.env.API_ORIGIN;
if (!apiOrigin?.startsWith('https://')) {
  throw new Error('Set API_ORIGIN to the https:// address of the API project');
}

export const config = {
  framework: 'vite',
  buildCommand: 'turbo run build',
  headers: [
    {
      source: '/(.*)',
      headers: Object.entries(securityHeaders).map(([key, value]) => ({ key, value })),
    },
  ],
  rewrites: [
    { source: '/api/:path*', destination: `${new URL(apiOrigin).origin}/api/:path*` },
    { source: '/offer', destination: '/offer.html' },
    // Everything else that is not a file is a client-side route.
    { source: '/(.*)', destination: '/index.html' },
  ],
};
