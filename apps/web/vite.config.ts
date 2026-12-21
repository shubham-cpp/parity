import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

import { exampleResult } from './example.ts';
import { securityHeaders } from './security-headers.ts';

const proxy = { '/api': process.env.API_ORIGIN ?? 'http://127.0.0.1:3000' };

/** Where the code can be read. Without it, the footer has no link, so a fork never shows a dead one. */
const sourceUrl = process.env.SOURCE_URL || null;
if (sourceUrl && !sourceUrl.startsWith('https://')) {
  throw new Error('SOURCE_URL has to be an https:// address');
}

/** Asks for the font together with the script, so that the text does not change its shape later. */
const fontFirst: Plugin = {
  name: 'font-first',
  apply: 'build',
  transformIndexHtml(_, { bundle = {} }) {
    const font = Object.keys(bundle).find((name) => /sans-latin-wght-normal.*\.woff2$/.test(name));
    if (!font) throw new Error('The build has no font to load first');
    const attrs = {
      rel: 'preload',
      as: 'font',
      type: 'font/woff2',
      href: `/${font}`,
      crossorigin: '',
    };
    return [{ tag: 'link', attrs, injectTo: 'head' }];
  },
};

export default defineConfig({
  // React Compiler memoizes components and hooks, so the code needs no useMemo or useCallback for speed.
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset({ panicThreshold: 'all_errors' })] }),
    fontFirst,
  ],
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
