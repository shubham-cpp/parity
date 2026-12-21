import { cases, fingerprintOf } from './cases.js';
import type { Case } from './cases.js';
import { grade } from './grade.js';
import type { SavedAnswer, SavedRun } from './results.js';
import { count, gatesFor, isAppReading, total } from './verdict.js';
import type { Gate, Outcome } from './verdict.js';

/** Everything known about one thinking effort from all its runs that still count. */
export interface Summary {
  /** The model with its effort, as in the saved runs. */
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

/** Grades one saved answer. */
export function outcomeOf(each: Case, saved: SavedAnswer): Outcome {
  const { output, error, milliseconds, dollars, inputTokens, outputTokens, thinkingTokens } = saved;
  return {
    each,
    grade: grade(each, output),
    milliseconds,
    dollars,
    tokens: inputTokens + outputTokens,
    thinkingTokens,
    ...(error && { error }),
  };
}

/** An answer to a case or prompt that has changed since is never graded as if it were new. */
const isCurrent = ({ caseId, fingerprint }: SavedAnswer) =>
  cases.some((each) => each.id === caseId && fingerprintOf(each) === fingerprint);

export const outdatedAnswers = (saved: readonly SavedRun[]) =>
  saved.flatMap(({ answers }) => answers).filter((answer) => !isCurrent(answer)).length;

/**
 * One summary for each thinking effort, in the order of their first run. After a case has changed,
 * only that case has to run again. Every case then counts equally often: as often as the one with
 * fewest answers. An effort without an answer to every case is left out.
 */
export function summarize(saved: readonly SavedRun[]): Summary[] {
  return [...new Set(saved.map(({ model }) => model))].flatMap((model) => {
    const own = saved.filter((run) => run.model === model);
    const current = own.flatMap(({ answers }) => answers).filter(isCurrent);
    const byCase = cases.map((each) => ({
      each,
      answers: current.filter(({ caseId }) => caseId === each.id),
    }));
    const runs = Math.min(...byCase.map(({ answers }) => answers.length));
    if (runs === 0) return [];
    const outcomes = byCase.flatMap(({ each, answers }) =>
      answers.slice(-runs).map((answer) => outcomeOf(each, answer)),
    );
    return [summaryOf(model, runs, own.at(-1)?.ranAt ?? '', outcomes)];
  });
}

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
