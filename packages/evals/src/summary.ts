import { cases, fingerprintOf, type Case } from './cases.js';
import { grade } from './grade.js';
import type { SavedRun } from './results.js';
import { count, gatesFor, isAppReading, total, type Gate, type Outcome } from './verdict.js';

/** Everything known about one model from all its runs that still count. */
export interface Summary {
  model: string;
  runs: number;
  lastRun: string;
  gates: Gate[];
  passed: boolean;
  /** Values in all policies of all runs. */
  readings: { right: number; wrong: number; missed: number; total: number };
  questions: { right: number; total: number };
  /** Averages for one policy of up to 15 pages. */
  averageMs: number;
  averageCents: number;
  averageThinking: number;
  times: { caseId: string; milliseconds: number }[];
  cases: { caseId: string; right: number; total: number; averageMs: number }[];
  mistakes: { caseId: string; text: string; runs: number }[];
  dollars: number;
}

/** Grades what was saved. Empty when a case or the prompt has changed since, or a case is missing. */
export function outcomesOf({ answers }: SavedRun, wanted: readonly Case[] = cases): Outcome[] {
  const outcomes = wanted.flatMap((each): Outcome[] => {
    const saved = answers.find(({ caseId }) => caseId === each.id);
    if (!saved || saved.fingerprint !== fingerprintOf(each)) return [];
    const { output, error, milliseconds, dollars, thinkingTokens } = saved;
    return [
      {
        each,
        grade: grade(each, output),
        milliseconds,
        dollars,
        tokens: saved.inputTokens + saved.outputTokens,
        thinkingTokens,
        ...(error && { error }),
      },
    ];
  });
  return outcomes.length === wanted.length ? outcomes : [];
}

/** One summary for each model, in the order of their first run. Outdated runs are left out. */
export function summarize(saved: readonly SavedRun[]): Summary[] {
  return [...new Set(saved.map(({ model }) => model))].flatMap((model) => {
    const runs = saved
      .filter((run) => run.model === model)
      .map((run) => ({ ranAt: run.ranAt, outcomes: outcomesOf(run) }))
      .filter(({ outcomes }) => outcomes.length > 0);
    const last = runs.at(-1);
    return last
      ? summaryOf(
          model,
          runs.length,
          last.ranAt,
          runs.flatMap(({ outcomes }) => outcomes),
        )
      : [];
  });
}

export const outdatedRuns = (saved: readonly SavedRun[]) =>
  saved.filter((run) => outcomesOf(run).length === 0).length;

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const average = (numbers: number[]) => (numbers.length === 0 ? 0 : sum(numbers) / numbers.length);

function summaryOf(model: string, runs: number, lastRun: string, outcomes: Outcome[]): Summary {
  const gates = gatesFor(outcomes);
  const read = total(outcomes.filter(({ each }) => 'pages' in each));
  const asked = total(outcomes.filter(({ each }) => !('pages' in each)));
  // A request that failed took no time, and would make the model look fast.
  const app = outcomes.filter((outcome) => isAppReading(outcome) && !outcome.error);
  return {
    model,
    runs,
    lastRun,
    gates,
    passed: gates.every(({ passed }) => passed),
    readings: { right: read.right, wrong: read.wrong, missed: read.missed, total: count(read) },
    questions: { right: asked.right, total: count(asked) },
    averageMs: average(app.map(({ milliseconds }) => milliseconds)),
    averageCents: average(app.map(({ dollars }) => dollars)) * 100,
    averageThinking: average(app.map(({ thinkingTokens }) => thinkingTokens)),
    times: app.map(({ each, milliseconds }) => ({ caseId: each.id, milliseconds })),
    cases: cases.map(({ id }) => {
      const own = outcomes.filter(({ each }) => each.id === id);
      const all = total(own);
      return {
        caseId: id,
        right: all.right,
        total: count(all),
        averageMs: average(own.map(({ milliseconds }) => milliseconds)),
      };
    }),
    mistakes: mistakesIn(outcomes),
    dollars: sum(outcomes.map(({ dollars }) => dollars)),
  };
}

/** Each mistake once, with the number of runs that made it. */
function mistakesIn(outcomes: Outcome[]): Summary['mistakes'] {
  const found = new Map<string, Summary['mistakes'][number]>();
  for (const { each, grade: result, error } of outcomes) {
    for (const text of error ? [error] : result.mistakes) {
      const key = `${each.id} ${text}`;
      const known = found.get(key);
      if (known) known.runs++;
      else found.set(key, { caseId: each.id, text, runs: 1 });
    }
  }
  return [...found.values()];
}
