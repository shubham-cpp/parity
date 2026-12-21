// `pnpm eval` checks the recorded results. `pnpm eval --live` asks the real model.
import type { Value } from '@parity/coverage';
import { extractFrom, openRouterReader, readPdfPages, readPolicy } from '@parity/reading';

import { samples } from './index.js';
import type { Sample } from './index.js';
import { count, judge } from './score.js';
import type { Judged } from './score.js';

const live = process.argv.includes('--live');
const apiKey = process.env.OPENROUTER_API_KEY;
if (live && !apiKey) {
  console.error('Set OPENROUTER_API_KEY to read with the real model.');
  process.exit(1);
}
const reader = live && apiKey ? openRouterReader(apiKey) : undefined;

async function evaluate({ pdf, answers, recording }: Sample): Promise<Judged[]> {
  const pages = await readPdfPages(pdf);
  const extracted = reader
    ? (await readPolicy(reader, pages)).extracted
    : extractFrom(recording.output, pages);
  if (!extracted) throw new Error('The recorded output is not valid');
  return judge(extracted, answers);
}

// Amounts are in cents, as everywhere in the code.
function said(value: Value | null): string {
  if (!value) return 'nothing usable';
  return value.status === 'stated' ? String(value.value) : value.status;
}

const groups: Record<Sample['kind'], Judged[]> = { tidy: [], realistic: [] };
const rows: Record<string, ReturnType<typeof count> | { error: string }> = {};
let failed = 0;
for (const sample of samples) {
  try {
    const judged = await evaluate(sample);
    rows[sample.id] = count(judged);
    groups[sample.kind].push(...judged);
    for (const { itemId, outcome, expected, said: answer, failure } of judged) {
      if (!/wrong|refused|not found/.test(outcome)) continue;
      console.log(
        `${sample.id}, ${itemId}: ${outcome}${failure ? ` (${failure})` : ''}. ` +
          `Policy: ${said(expected)}. Reading: ${said(answer)}.`,
      );
    }
  } catch (error) {
    failed++;
    const message = error instanceof Error ? error.message : 'failed';
    rows[sample.id] = { error: message };
    if (/answered 4\d\d/.test(message)) break; // the key, credit or quota: more requests would not help
  }
}
rows['ALL TIDY'] = count(groups.tidy);
rows['ALL REALISTIC'] = count(groups.realistic);

const recordedBy = [
  ...new Set(
    samples.map(({ recording }) => `${recording.model} on ${recording.recordedAt.slice(0, 10)}`),
  ),
];
console.log(
  reader ? `Live readings by ${reader.model}` : `Results recorded by ${recordedBy.join(', ')}`,
);
console.table(rows);
console.log(
  '"wrong, shown" values look like right ones on the screen. A person has to catch them.\nThe tidy samples print our own labels. The realistic ones do not, but we wrote them too, so neither predicts results on real policies.',
);
if (failed > 0) {
  console.error(`${failed} documents could not be evaluated.`);
  process.exitCode = 1;
}
