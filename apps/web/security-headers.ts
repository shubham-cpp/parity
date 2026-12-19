/** Sent with every page: by Vercel through vercel.ts, and by `vite preview`, which the tests use. */
export const securityHeaders = {
  'Content-Security-Policy': [
    "default-src 'self'",
    // Ant Design adds its styles to the page while it runs.
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};
