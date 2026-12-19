// Judges models for Parity. See docs/model-evals.md.
//   pnpm eval:models                        the model in OPENROUTER_MODEL_SLUG
//   pnpm eval:models a/model b/model@low    these models, with an optional thinking effort
//   pnpm eval:models --only sums,broken-text   some cases, without saving
//   pnpm eval:models --saved                compare earlier results, for free
import { parseArgs } from 'node:util';
import { cases, fingerprintOf, promptFor, type Case } from './cases.js';
import { grade } from './grade.js';
import { ask } from './openrouter.js';
import { save, savedResults, type SavedAnswer, type SavedResult } from './results.js';
import { count, gatesFor, total, type Outcome } from './verdict.js';

const AT_ONCE = 5;

async function answer(apiKey: string, model: string, each: Case): Promise<SavedAnswer> {
  const about = { caseId: each.id, fingerprint: fingerprintOf(each) };
  try {
    const { text, ...used } = await ask(apiKey, model, promptFor(each));
    return { ...about, output: text, ...used };
  } catch (error) {
    const none = { milliseconds: 0, inputTokens: 0, outputTokens: 0, dollars: 0 };
    return {
      ...about,
      output: '',
      error: error instanceof Error ? error.message : 'failed',
      ...none,
    };
  }
}

async function run(apiKey: string, model: string, chosen: readonly Case[]): Promise<SavedResult> {
  const waiting = [...chosen];
  const answers: SavedAnswer[] = [];
  const work = async () => {
    for (let each = waiting.shift(); each; each = waiting.shift()) {
      answers.push(await answer(apiKey, model, each));
      process.stderr.write(`\r${model}: ${answers.length}/${chosen.length} cases`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  process.stderr.write('\n');
  return { model, ranAt: new Date().toISOString(), answers };
}

/** Grades what was saved. A case that changed since then is left out, never graded as it is now. */
function outcomesOf({ answers }: SavedResult): Outcome[] {
  return cases.flatMap((each) => {
    const saved = answers.find(({ caseId }) => caseId === each.id);
    if (saved?.fingerprint !== fingerprintOf(each)) return [];
    const { output, error, milliseconds, dollars, inputTokens, outputTokens } = saved;
    return {
      each,
      grade: grade(each, output),
      milliseconds,
      dollars,
      tokens: inputTokens + outputTokens,
      ...(error && { error }),
    };
  });
}

const seconds = (milliseconds: number) => `${(milliseconds / 1000).toFixed(1)} s`;
const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const spent = (outcomes: Outcome[]) => `$${sum(outcomes.map((o) => o.dollars)).toFixed(4)}`;

function report({ model }: SavedResult, outcomes: Outcome[]): void {
  console.log(`\n=== ${model} ===\n`);
  for (const {
    each,
    grade: { mistakes },
    error,
  } of outcomes) {
    for (const mistake of error ? [error] : mistakes) console.log(`${each.id} | ${mistake}`);
  }
  console.table(
    Object.fromEntries(
      outcomes.map(({ each, grade: g, milliseconds, tokens }) => [
        each.id,
        {
          tests: each.group,
          right: `${g.right}/${count(g)}`,
          wrong: g.wrong,
          missed: g.missed,
          time: seconds(milliseconds),
          tokens,
        },
      ]),
    ),
  );
}

function judge(outcomes: Outcome[]): void {
  const gates = gatesFor(outcomes);
  console.table(
    Object.fromEntries(
      gates.map(({ name, measured, needed, passed }) => [
        name,
        { measured, needed, result: passed ? 'pass' : 'FAIL' },
      ]),
    ),
  );
  const failed = gates.filter(({ passed }) => !passed);
  console.log(
    failed.length === 0
      ? 'GOOD ENOUGH for Parity.'
      : `NOT GOOD ENOUGH yet. Failed: ${failed.map(({ name }) => name).join('; ')}.`,
  );
  console.log(`This run cost ${spent(outcomes)}.`);
}

function compare(results: SavedResult[]): void {
  console.table(
    Object.fromEntries(
      results.map((result) => {
        const outcomes = outcomesOf(result);
        const complete = outcomes.length === cases.length;
        const readings = outcomes.filter(({ each }) => 'pages' in each);
        const read = total(readings);
        const asked = total(outcomes.filter(({ each }) => !('pages' in each)));
        return [
          result.model,
          {
            ran: result.ranAt.slice(0, 10),
            read: `${read.right}/${count(read)}`,
            wrong: read.wrong,
            missed: read.missed,
            general: `${asked.right}/${count(asked)}`,
            'average time': seconds(sum(readings.map((o) => o.milliseconds)) / readings.length),
            cost: spent(outcomes),
            // A part of the cases cannot give a verdict on the whole.
            verdict: !complete
              ? 'out of date, run again'
              : gatesFor(outcomes).every(({ passed }) => passed)
                ? 'good enough'
                : 'not good enough',
          },
        ];
      }),
    ),
  );
}

const { values: options, positionals: models } = parseArgs({
  allowPositionals: true,
  options: { only: { type: 'string' }, saved: { type: 'boolean' } },
});
const only = options.only?.split(',');

if (options.saved) {
  compare(savedResults());
} else {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const fallback = process.env.OPENROUTER_MODEL_SLUG;
  if (models.length === 0 && fallback) models.push(fallback);
  const chosen = only ? cases.filter(({ id }) => only.includes(id)) : cases;
  if (!apiKey || models.length === 0 || chosen.length === 0) {
    console.error(
      `Set OPENROUTER_API_KEY, and name a model or set OPENROUTER_MODEL_SLUG.\nCases: ${cases.map(({ id }) => id).join(', ')}`,
    );
    process.exit(1);
  }
  const results: SavedResult[] = [];
  for (const model of models) {
    const result = await run(apiKey, model, chosen);
    const outcomes = outcomesOf(result);
    report(result, outcomes);
    if (only) console.log(`This run cost ${spent(outcomes)}. Not saved: only some cases ran.`);
    else {
      judge(outcomes);
      save(result);
    }
    results.push(result);
  }
  if (results.length > 1 && !only) compare(results);
}
