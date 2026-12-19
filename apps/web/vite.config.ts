import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { exampleResult } from './example.ts';
import { securityHeaders } from './security-headers.ts';

const proxy = { '/api': process.env.API_ORIGIN ?? 'http://127.0.0.1:3000' };

/** Where the code can be read. Without it, the footer has no link, so a fork never shows a dead one. */
const sourceUrl = process.env.SOURCE_URL || null;
if (sourceUrl && !sourceUrl.startsWith('https://')) {
  throw new Error('SOURCE_URL has to be an https:// address');
}

export default defineConfig({
  plugins: [react()],
  define: {
    __EXAMPLE__: JSON.stringify(exampleResult()),
    __SOURCE_URL__: JSON.stringify(sourceUrl),
  },
  server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
  preview: { host: '127.0.0.1', strictPort: true, proxy, headers: securityHeaders },
  // The client's page is built apart from everything that is made for the agent.
  build: { rolldownOptions: { input: ['index.html', 'offer.html'] } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', '*.test.ts'],
    setupFiles: 'src/test-setup.ts',
  },
});
