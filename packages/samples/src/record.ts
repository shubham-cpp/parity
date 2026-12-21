// `pnpm record [sample ids]` reads the samples with the real model and stores its raw output in
// place of the current recordings. A sample that fails keeps the recording it had.
import { writeFile } from 'node:fs/promises';

import { openRouterReader, readPdfPages, readPolicy } from '@parity/reading';

import { samples } from './index.js';
import type { Recording } from './index.js';

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error('Set OPENROUTER_API_KEY to record real results.');
  process.exit(1);
}
const reader = openRouterReader(apiKey);
const wanted = process.argv.slice(2);

for (const { id, pdf, sha256 } of samples) {
  if (wanted.length > 0 && !wanted.includes(id)) continue;
  try {
    const pages = await readPdfPages(pdf);
    const startedAt = performance.now();
    const { output } = await readPolicy(reader, pages);
    const recording: Recording = {
      model: reader.model,
      recordedAt: new Date().toISOString(),
      milliseconds: Math.ceil(performance.now() - startedAt),
      sha256,
      output,
    };
    const file = new URL(`../recordings/${id}.json`, import.meta.url);
    await writeFile(file, `${JSON.stringify(recording, null, 2)}\n`);
    console.log(`${id}: recorded`);
  } catch (error) {
    process.exitCode = 1;
    const message = error instanceof Error ? error.message : 'failed';
    console.error(`${id}: ${message}`);
    if (/answered 4\d\d/.test(message)) break; // the key, credit or quota: more requests would not help
  }
}
