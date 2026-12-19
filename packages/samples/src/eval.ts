// `pnpm eval` checks the recorded results. `pnpm eval --live` asks the real model.
import type { Value } from '@parity/coverage';
import { extractFrom, geminiReader, readPdfPages, readPolicy } from '@parity/reading';
import { samples, type Sample } from './index.js';
import { count, judge, type Judged } from './score.js';

const live = process.argv.includes('--live');
const apiKey = process.env.GEMINI_API_KEY;
if (live && !apiKey) {
  console.error('Set GEMINI_API_KEY to read with the real model.');
  process.exit(1);
}
const reader = live && apiKey ? geminiReader(apiKey, process.env.GEMINI_MODEL) : undefined;

async function evaluate({ pdf, answers, recording }: Sample): Promise<Judged[]> {
  const pages = await readPdfPages(pdf);
  const extracted = reader
    ? (await readPolicy(reader, pages)).extracted
    : extractFrom(recording.output, pages);
  if (!extracted) throw new Error('The recorded output is not valid');
  return judge(extracted, answers);
}

/** One row of the table. "Read right" counts only what the policy states. */
function row(judged: readonly Judged[]) {
  const counts = count(judged);
  const right = counts.checked + counts.look + counts.failed;
  const stated = judged.filter(({ expected }) => expected.status !== 'unknown').length;
  return { 'read right': `${right}/${stated}`, ...counts };
}

// Amounts are in cents, as everywhere in the code.
const said = (value: Value | null) =>
  !value ? 'nothing usable' : value.status === 'stated' ? String(value.value) : value.status;

const groups = { tidy: [] as Judged[], realistic: [] as Judged[] };
const rows: Record<string, object> = {};
let failed = 0;
for (const sample of samples) {
  try {
    const judged = await evaluate(sample);
    rows[sample.id] = row(judged);
    groups[sample.kind].push(...judged);
    for (const { itemId, outcome, expected, said: answer, flag } of judged) {
      if (!/wrong|failed|not found/.test(outcome)) continue;
      console.log(
        `${sample.id}, ${itemId}: ${outcome}${flag ? ` (${flag})` : ''}. ` +
          `Policy: ${said(expected)}. Reading: ${said(answer)}.`,
      );
    }
  } catch (error) {
    failed++;
    const message = error instanceof Error ? error.message : 'failed';
    rows[sample.id] = { 'read right': message };
    if (message.includes('429')) break; // the quota is used, so more requests would not help
  }
}
rows['ALL TIDY'] = row(groups.tidy);
rows['ALL REALISTIC'] = row(groups.realistic);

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
  'The tidy samples print our own labels, and the check knows those. The realistic ones do not, but we wrote them too. So neither number predicts results on real policies.',
);
if (failed > 0) console.error(`${failed} documents could not be evaluated.`);

// A live run is a measurement, so wrong values are a result and not an error. A recorded run
// guards the source check: a wrong value that gets through means the check became weaker.
const wrongChecked = count([...groups.tidy, ...groups.realistic])['wrong, checked'];
if (failed > 0 || (!reader && wrongChecked > 0)) process.exitCode = 1;
