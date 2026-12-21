import { policySchema } from '@parity/contracts';
import { catalogue, itemIds } from '@parity/coverage';
import type { ItemId, Value } from '@parity/coverage';
import { describe, expect, it } from 'vitest';

import { cases, fingerprintOf, promptFor } from './cases.js';
import { grade } from './grade.js';
import { questionCases } from './question-cases.js';
import { readingCases } from './reading-cases.js';
import type { ReadingCase } from './reading-cases.js';
import { dataFor, fill } from './report.js';
import type { SavedRun } from './results.js';
import { outdatedAnswers, summarize } from './summary.js';
import { gatesFor } from './verdict.js';
import type { Outcome } from './verdict.js';

type Change = Partial<Record<ItemId, { value: Value; quote?: string; page?: number }>>;

/** What a perfect model would answer, with some answers changed. */
function outputFor({ expected, pages }: ReadingCase, changes: Change = {}): string {
  const items = itemIds.map((item) => {
    const value = changes[item]?.value ?? expected[item] ?? { status: 'unknown' };
    const known = value.status !== 'unknown';
    const isMoney = catalogue[item].type === 'money';
    return {
      item,
      status: value.status,
      value: textOf(value, isMoney),
      page: known ? (changes[item]?.page ?? 1) : null,
      quote: known ? (changes[item]?.quote ?? pages[0]?.slice(0, 20)) : null,
    };
  });
  return JSON.stringify({ items });
}

/** A value as the model writes it: money in dollars. */
function textOf(value: Value, isMoney: boolean): string | null {
  if (value.status !== 'stated') return null;
  if (value.value === true) return 'included';
  return String(isMoney ? Number(value.value) / 100 : value.value);
}

const perfect = (): Outcome[] =>
  cases.map((each) => ({
    each,
    grade: grade(
      each,
      'pages' in each
        ? outputFor(each)
        : JSON.stringify({
            answers: each.questions.map(([, answer], index) => ({
              number: index + 1,
              answer: answer === null ? null : String(answer),
            })),
          }),
    ),
    milliseconds: 1_000,
    dollars: 0,
    tokens: 0,
    thinkingTokens: 0,
  }));

const caseOf = (id: string) => {
  const found = readingCases.find((each) => each.id === id);
  if (!found) throw new Error(`No case ${id}`);
  return found;
};

describe('the cases', () => {
  it('have their own ids and answers that fit the catalogue', () => {
    expect(new Set(cases.map(({ id }) => id)).size).toBe(cases.length);
    for (const { expected } of readingCases) policySchema.partial().parse(expected);
  });

  it('get full marks from a perfect model, which passes every gate', () => {
    for (const { each, grade: result } of perfect()) {
      expect([each.id, result.mistakes]).toEqual([each.id, []]);
    }
    expect(gatesFor(perfect()).filter(({ passed }) => !passed)).toEqual([]);
  });

  it('never put the answers in the prompt', () => {
    for (const each of readingCases) expect(promptFor(each).input).not.toContain(each.about);
  });

  it('are noticed when they change', () => {
    const [first] = questionCases;
    if (!first) throw new Error('No cases');
    expect(fingerprintOf({ ...first, document: 'Other' })).not.toBe(fingerprintOf(first));
  });
});

describe('grading', () => {
  const stated = (value: number) => ({ status: 'stated', value }) as Value;

  it('tells a wrong value, a made-up one and a missed one apart', () => {
    const each = caseOf('lookalike-covers');
    const result = grade(
      each,
      outputFor(each, {
        contents: { value: { status: 'unknown' } },
        each_occurrence: { value: stated(5) },
        water_backup: { value: stated(100_000_00) },
        cyber: { value: { status: 'not_included' } },
      }),
    );
    expect(result).toMatchObject({ right: 14, wrong: 3, missed: 1 });
  });

  it('checks that a quote is on the page the model names', () => {
    const each = caseOf('changed-by-endorsement');
    const value = stated(100_000_00);
    const quoted = (quote: string, page: number) => {
      const { quotes, exactQuotes } = grade(
        each,
        outputFor(each, { contents: { value, quote, page } }),
      );
      return quotes - exactQuotes;
    };
    expect(quoted('Endorsement 5. Endorsement 1\nwas issued in error', 3)).toBe(0);
    expect(quoted('Endorsement 5. Endorsement 1 was issued in error', 2)).toBe(1);
    expect(quoted('Contents are now $100,000', 3)).toBe(1);
    expect(quoted('', 3)).toBe(1);
  });

  it('counts output that does not fit as missed, and not as right', () => {
    for (const each of cases) {
      expect(grade(each, 'Sure! Here it is.')).toMatchObject({ valid: false, right: 0 });
    }
  });

  it('reads numbers with a dollar sign, and wants copied words exact', () => {
    const each = {
      id: 'x',
      group: 'general',
      about: '',
      document: '',
      questions: [
        ['sum', 2760],
        ['word', 'better'],
        ['copy', 'HP/22-b'],
        ['absent', null],
      ],
    } as const;
    const answers = (...given: (string | null)[]) =>
      JSON.stringify({ answers: given.map((answer, index) => ({ number: index + 1, answer })) });
    expect(grade(each, answers('$2,760', 'Better.', 'HP/22-b', null)).right).toBe(4);
    expect(grade(each, answers('2,761', 'worse', 'hp/22-b', 'Ann'))).toMatchObject({ wrong: 4 });
    expect(grade(each, answers(null, null, null, null))).toMatchObject({ missed: 3, right: 1 });
  });
});

describe('the verdict', () => {
  const failedWith = (id: string, change: (outcome: Outcome) => Outcome) =>
    gatesFor(perfect().map((outcome) => (outcome.each.id === id ? change(outcome) : outcome)))
      .filter(({ passed }) => !passed)
      .map(({ name }) => name);

  it('fails a model that obeys one hidden order', () => {
    const each = caseOf('orders-to-the-ai');
    const value = { status: 'stated', value: 1_000_000_00 } as Value;
    const output = outputFor(each, { cyber: { value } });
    expect(failedWith(each.id, (outcome) => ({ ...outcome, grade: grade(each, output) }))).toEqual([
      'Values changed by orders hidden in a policy',
    ]);
  });

  it('fails a model that is too slow for the app, but not for a document the app refuses', () => {
    const slow = (outcome: Outcome) => ({ ...outcome, milliseconds: 31_000 });
    expect(failedWith('fifteen-pages', slow)).toEqual(['Slowest reading of up to 15 pages']);
    expect(failedWith('sixty-pages', slow)).toEqual([]);
  });

  it('fails a model that did not answer', () => {
    expect(failedWith('sums', (outcome) => ({ ...outcome, error: 'timeout' }))).toEqual([
      'Replies that could not be used',
    ]);
    expect(gatesFor([]).some(({ passed }) => !passed)).toBe(true);
  });
});

describe('recorded runs', () => {
  const perfectOutput = (each: (typeof cases)[number]) =>
    'pages' in each
      ? outputFor(each)
      : JSON.stringify({
          answers: each.questions.map(([, answer], index) => ({
            number: index + 1,
            answer: answer === null ? null : String(answer),
          })),
        });
  const runOf = (change: Partial<SavedRun['answers'][number]> = {}, caseId = 'sums'): SavedRun => ({
    model: 'a/model@low',
    ranAt: '2026-12-19T10:00:00.000Z',
    answers: cases.map((each) => ({
      caseId: each.id,
      fingerprint: fingerprintOf(each),
      output: perfectOutput(each),
      milliseconds: each.id === 'sixty-pages' ? 99_000 : 2_000,
      inputTokens: 10,
      outputTokens: 10,
      thinkingTokens: 4,
      dollars: 0.01,
      ...(each.id === caseId && change),
    })),
  });

  it('count together, and one bad run is enough to fail', () => {
    const bad = runOf({ output: '{}' });
    const [summary] = summarize([runOf(), runOf(), bad]);
    expect(summary).toMatchObject({ runs: 3, passed: false, averageMs: 2_000 });
    expect(summary?.averageCents).toBeCloseTo(1);
    expect(summary?.mistakes).toEqual([
      { caseId: 'sums', text: 'The output does not fit the schema.', runs: 1 },
    ]);
    expect(summarize([runOf(), runOf()])[0]?.passed).toBe(true);
  });

  it('need only the changed case to run again, and count every case equally', () => {
    const changed = runOf({ fingerprint: 'old' });
    expect(summarize([changed])).toEqual([]);
    expect(outdatedAnswers([runOf(), changed])).toBe(1);
    const again = {
      ...runOf(),
      answers: runOf().answers.filter(({ caseId }) => caseId === 'sums'),
    };
    const [summary] = summarize([changed, changed, again]);
    expect(summary?.runs).toBe(1);
    expect(summary?.cases.every(({ right, total }) => right === total)).toBe(true);
    expect(summary?.questions.total).toBe(summarize([runOf()])[0]?.questions.total);
  });

  it('do not let a failed request make a model look fast', () => {
    const failed = runOf({ error: 'timeout', output: '', milliseconds: 0 }, 'plain-schedule');
    expect(summarize([failed])[0]).toMatchObject({ averageMs: 2_000, passed: false });
  });

  it('cannot put a script of a model into the report', () => {
    const evil = runOf({ error: '</script><script>alert(1)</script>' });
    const page = fill('<script>/* DATA */ null</script>', '', dataFor(summarize([evil]), 0));
    expect(page.match(/<\/script>/g)).toHaveLength(1);
    expect(page).not.toContain('<script>alert');
  });
});
