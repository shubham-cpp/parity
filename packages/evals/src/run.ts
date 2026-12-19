// Judges models for Parity. See docs/model-evals.md.
//   pnpm eval:models                           the model in OPENROUTER_MODEL_SLUG
//   pnpm eval:models a/model b/model@low       these models, with an optional thinking effort
//   pnpm eval:models --repeat 3                three runs, to see how steady a model is
//   pnpm eval:models --only sums,broken-text   only these, e.g. after changing them
//   pnpm eval:models --saved                   compare everything recorded, for free
import { parseArgs } from 'node:util';
import { cases, fingerprintOf, promptFor, type Case } from './cases.js';
import { ask } from './openrouter.js';
import { writeReport } from './report.js';
import { savedRuns, saveRun, type SavedAnswer, type SavedRun } from './results.js';
import { outcomeOf, outdatedAnswers, summarize, type Summary } from './summary.js';
import { count } from './verdict.js';

/** For each model. More would be faster, but could make the answers themselves slower. */
const AT_ONCE = 5;

async function answer(apiKey: string, model: string, each: Case): Promise<SavedAnswer> {
  const about = { caseId: each.id, fingerprint: fingerprintOf(each) };
  try {
    const { text, ...used } = await ask(apiKey, model, promptFor(each));
    return { ...about, output: text, ...used };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'failed';
    const none = {
      milliseconds: 0,
      inputTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      dollars: 0,
      retries: 0,
    };
    return { ...about, output: '', error: message, ...none };
  }
}

async function run(apiKey: string, model: string, chosen: readonly Case[]): Promise<SavedRun> {
  const waiting = [...chosen];
  const answers: SavedAnswer[] = [];
  const work = async () => {
    for (let each = waiting.shift(); each; each = waiting.shift()) {
      answers.push(await answer(apiKey, model, each));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  console.log(`${model}: ${answers.length} cases done`);
  return { model, ranAt: new Date().toISOString(), answers };
}

const seconds = (milliseconds: number) => `${(milliseconds / 1000).toFixed(1)} s`;

function printDetails({ model, runs, mistakes, gates, passed }: Summary): void {
  console.log(`\n=== ${model}, ${runs} ${runs === 1 ? 'run' : 'runs'} ===\n`);
  for (const { caseId, text, runs: times } of mistakes) {
    console.log(`${caseId} | ${text}${runs > 1 ? ` (${times} of ${runs} runs)` : ''}`);
  }
  console.table(
    Object.fromEntries(
      gates.map((gate) => [
        gate.name,
        {
          measured: gate.measured,
          needed: gate.needed,
          result: gate.passed ? 'pass' : 'FAIL',
        },
      ]),
    ),
  );
  console.log(passed ? 'GOOD ENOUGH for Parity.' : 'NOT GOOD ENOUGH yet.');
}

function printComparison(models: readonly Summary[]): void {
  console.table(
    Object.fromEntries(
      models.map((each) => [
        each.model,
        {
          runs: each.runs,
          'values right': `${each.readings.right}/${each.readings.total}`,
          wrong: each.readings.wrong,
          missed: each.readings.missed,
          questions: `${each.questions.right}/${each.questions.total}`,
          'one policy': seconds(each.averageMs),
          'cents each': each.averageCents.toFixed(3),
          verdict: each.passed ? 'good enough' : 'not good enough',
        },
      ]),
    ),
  );
}

const { values: options, positionals: models } = parseArgs({
  allowPositionals: true,
  options: {
    only: { type: 'string' },
    repeat: { type: 'string', default: '1' },
    saved: { type: 'boolean', default: false },
  },
});

if (!options.saved) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (models.length === 0 && process.env.OPENROUTER_MODEL_SLUG) {
    models.push(process.env.OPENROUTER_MODEL_SLUG);
  }
  const only = options.only?.split(',');
  const chosen = only ? cases.filter(({ id }) => only.includes(id)) : cases;
  const repeat = Number(options.repeat);
  const validRepeat = Number.isInteger(repeat) && repeat >= 1 && repeat <= 10;
  if (!apiKey || models.length === 0 || chosen.length !== (only ?? cases).length || !validRepeat) {
    console.error(
      'Set OPENROUTER_API_KEY, and name a model or set OPENROUTER_MODEL_SLUG. Repeat 1 to 10 times.\n' +
        `Cases: ${cases.map(({ id }) => id).join(', ')}`,
    );
    process.exit(1);
  }

  await Promise.all(
    models.map(async (model) => {
      for (let round = 0; round < repeat; round++) {
        const result = await run(apiKey, model, chosen);
        saveRun(result);
        if (!only) continue;
        for (const each of chosen) {
          const saved = result.answers.find(({ caseId }) => caseId === each.id);
          if (!saved) continue;
          const { grade: own, error, milliseconds } = outcomeOf(each, saved);
          console.log(`${each.id}: ${own.right}/${count(own)}, ${seconds(milliseconds)}`);
          for (const mistake of error ? [error] : own.mistakes) console.log(`  ${mistake}`);
        }
      }
    }),
  );
}

const saved = savedRuns();
const summaries = summarize(saved);
const shown = options.saved || options.only ? [] : models;
for (const summary of summaries) if (shown.includes(summary.model)) printDetails(summary);
printComparison(summaries);
const outdated = outdatedAnswers(saved);
if (outdated > 0)
  console.log(`${outdated} older answers left out: the case or the prompt changed.`);
console.log(`Charts: ${writeReport(summaries, outdated)}`);
