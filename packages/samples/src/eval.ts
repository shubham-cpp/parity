// `pnpm eval` checks the recorded results. `pnpm eval --live` asks the real model.
import type { Value } from '@parity/coverage';
import { extractFrom, geminiReader, readPdfPages, readPolicy } from '@parity/reading';
import { samples, type Sample } from './index.js';
import { problems, score, type Score } from './score.js';

const live = process.argv.includes('--live');
const apiKey = process.env.GEMINI_API_KEY;
if (live && !apiKey) {
  console.error('Set GEMINI_API_KEY to read with the real model.');
  process.exit(1);
}
const reader = live && apiKey ? geminiReader(apiKey, process.env.GEMINI_MODEL) : undefined;

async function evaluate({ pdf, answers, recording }: Sample) {
  const pages = await readPdfPages(pdf);
  const startedAt = performance.now();
  const extracted = reader
    ? (await readPolicy(reader, pages)).extracted
    : extractFrom(recording.output, pages);
  if (!extracted) throw new Error('The recorded output is not valid');
  const recordedTime = recording.author === 'model' ? recording.milliseconds : undefined;
  const milliseconds = reader ? performance.now() - startedAt : recordedTime;
  return { ...score(extracted, answers), milliseconds, problems: problems(extracted, answers) };
}

const total: Score = { right: 0, missed: 0, wrongAccepted: 0, wrongStopped: 0 };
let items = 0;
let time = 0;
let failed = 0;
const seconds = (milliseconds?: number) =>
  milliseconds ? `${(milliseconds / 1000).toFixed(1)} s` : '-';
const said = (value: Value | null) =>
  !value ? 'nothing usable' : value.status === 'stated' ? String(value.value) : value.status;
const failures: string[] = [];
const rows: Record<string, Record<string, string | number>> = {};
const row = (result: Score, count: number, milliseconds?: number) => ({
  right: `${result.right}/${count}`,
  missed: result.missed,
  'wrong, accepted': result.wrongAccepted,
  'wrong, stopped': result.wrongStopped,
  time: seconds(milliseconds),
});

for (const sample of samples) {
  try {
    const result = await evaluate(sample);
    const count = result.right + result.missed + result.wrongAccepted;
    rows[sample.id] = row(result, count, result.milliseconds);
    for (const key of Object.keys(total) as (keyof Score)[]) total[key] += result[key];
    items += count;
    for (const { itemId, kind, expected, said: answer, flag } of result.problems) {
      failures.push(
        `${sample.id}, ${itemId}: ${kind}${flag ? ` (${flag})` : ''}. ` +
          `Policy: ${said(expected)}. Reading: ${said(answer)}.`,
      );
    }
    time += result.milliseconds ?? 0;
  } catch (error) {
    failed++;
    const message = error instanceof Error ? error.message : 'failed';
    rows[sample.id] = { right: message };
    if (message.includes('429')) break; // the quota is used, so more requests would not help
  }
}
rows['all documents'] = row(total, items, time);

// Amounts are in cents, as everywhere in the code.
for (const failure of failures) console.log(failure);

const placeholders = samples.filter(({ recording }) => recording.author === 'placeholder').length;
console.log(reader ? `Live readings by ${reader.model}` : 'Recorded results');
console.table(rows);
if (!reader && placeholders > 0) {
  console.log(
    `NOT AN ACCURACY MEASUREMENT: ${placeholders} of ${samples.length} recorded results were written by ` +
      'hand, with mistakes on purpose. No model read those documents. They only show that parsing and ' +
      'the source check work. Run `pnpm record` with a Gemini key to replace them.',
  );
}
if (failed > 0) console.error(`${failed} documents could not be evaluated.`);

// A live run is a measurement, so wrong values are a result and not an error. A recorded run
// guards the source check: a wrong value that gets through means the check became weaker.
if (failed > 0 || (!reader && total.wrongAccepted > 0)) process.exitCode = 1;
