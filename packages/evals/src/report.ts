import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { cases } from './cases.js';
import type { Summary } from './summary.js';
import { APP_TIMEOUT_MS } from './verdict.js';

/** Writes one HTML file that works without a server or the internet. Returns its path. */
export function writeReport(efforts: readonly Summary[], outdated: number): string {
  const template = readFileSync(new URL('../report/page.html', import.meta.url), 'utf8');
  const library = readFileSync(new URL(import.meta.resolve('echarts/dist/echarts.min.js')), 'utf8');
  const file = new URL('../report/index.html', import.meta.url);
  writeFileSync(file, fill(template, library, dataFor(efforts, outdated)));
  return fileURLToPath(file);
}

export const dataFor = (efforts: readonly Summary[], outdated: number) => ({
  madeAt: new Date().toISOString(),
  limitMs: APP_TIMEOUT_MS,
  outdated,
  cases: cases.map(({ id, group, about }) => ({ id, group, about })),
  efforts,
});

/** The data holds words of a model, so "</script>" in it must not end the script. */
export const fill = (template: string, library: string, data: ReturnType<typeof dataFor>) =>
  template
    .replace('/* ECHARTS */', () => library)
    .replace('/* DATA */ null', () => JSON.stringify(data).replaceAll('<', String.raw`\u003c`));
