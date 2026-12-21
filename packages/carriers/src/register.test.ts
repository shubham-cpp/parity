import { answersSchema } from '@parity/contracts';
import { describe, expect, it } from 'vitest';

import { merge, register, shared } from './index.js';
import type { Carrier, Endorsement, Question } from './index.js';
import { carrierWith } from './test-carrier.js';

const { rating, cover } = carrierWith({});
const yes = { question: 'deep_frying', is: true };

describe('register', () => {
  it('accepts definitions that fit, and returns them', () => {
    const carriers = [
      carrierWith({ id: 'a', questions: [{ ask: shared.keeps_perishables }] }),
      carrierWith({
        id: 'b',
        questions: [
          { ask: shared.keeps_perishables },
          {
            ask: shared.perishable_stock_value,
            when: { question: 'keeps_perishables', is: true },
            because: 'Because',
          },
        ],
      }),
    ];
    expect(register(carriers)).toBe(carriers);
  });

  it.each<[string, Partial<Carrier>, string]>([
    ['a carrier id used twice', { id: 'first' }, 'the id "first" is already used'],
    [
      'two different questions with one id',
      { questions: [{ ask: { ...shared.employees, text: 'Something else?' } }] },
      'another carrier defines "employees" differently',
    ],
    [
      'a question listed twice',
      { questions: [{ ask: shared.takes_cards }, { ask: shared.takes_cards }] },
      '"takes_cards" is asked twice',
    ],
    [
      'circular conditions',
      {
        questions: [
          { ask: shared.fire_suppression, when: yes, because: 'Because' },
          {
            ask: shared.deep_frying,
            when: { question: 'fire_suppression', is: true },
            because: 'Because',
          },
        ],
      },
      'a condition on "deep_frying"',
    ],
    [
      'a follow-up without a reason',
      {
        questions: [
          { ask: shared.deep_frying },
          { ask: shared.fire_suppression, when: yes, because: ' ' },
        ],
      },
      '"fire_suppression" does not say why it is asked',
    ],
    [
      'a question in a chapter that does not exist',
      { questions: [{ ask: { ...shared.takes_cards, chapter: 'pets' as 'food' } }] },
      '"takes_cards" is in no part of the form',
    ],
    [
      'a yes or no question that is called the same amount as a limit',
      {
        questions: [
          { ask: { ...shared.takes_cards, hintFrom: { item: 'contents', isSameAmount: true } } },
        ],
      },
      '"takes_cards" is not the same amount as "contents"',
    ],
    [
      'a decline on a question it does not ask',
      { declines: [{ when: yes, reason: 'No.' }] },
      'a condition on "deep_frying"',
    ],
    [
      'an adjustment for an answer nobody can give',
      {
        questions: [{ ask: shared.business_type }],
        rating: {
          ...rating,
          adjustments: [
            { label: 'Casino', when: { question: 'business_type', is: 'casino' }, percent: 1 },
          ],
        },
      },
      'a condition on "business_type"',
    ],
    [
      'a list with an answer nobody can give',
      {
        questions: [
          { ask: shared.business_type },
          {
            ask: shared.deep_frying,
            when: { question: 'business_type', isOneOf: ['cafe', 'casino'] },
            because: 'Because',
          },
        ],
      },
      'a condition on "business_type"',
    ],
    [
      'an empty list',
      {
        questions: [
          { ask: shared.business_type },
          {
            ask: shared.deep_frying,
            when: { question: 'business_type', isOneOf: [] },
            because: 'Because',
          },
        ],
      },
      'a condition on "business_type"',
    ],
    [
      'a number compared with a yes or no question',
      {
        questions: [{ ask: shared.takes_cards }],
        declines: [{ when: { question: 'takes_cards', atLeast: 1 }, reason: 'No.' }],
      },
      'a condition on "takes_cards"',
    ],
    [
      'a rate on something that is not money',
      {
        questions: [{ ask: shared.employees }],
        rating: { ...rating, perThousand: [{ label: 'Staff', question: 'employees', cents: 1 }] },
      },
      '"employees" is not a money question',
    ],
    [
      'cover from a question it does not ask',
      { cover: { ...cover, contents: { status: 'from_answer', question: 'contents_value' } } },
      '"contents_value" is not a money question',
    ],
    [
      'a simple answer worked out from something that is not a number',
      {
        questions: [
          { ask: shared.takes_cards },
          {
            ask: {
              id: 'modern',
              text: 'Modern?',
              clientText: 'Modern?',
              chapter: 'business',
              type: 'yes_no',
              derivedFrom: { question: 'takes_cards', bands: [{ from: 0, answer: true }] },
            },
          },
        ],
      },
      '"modern" needs a number from "takes_cards"',
    ],
  ])('refuses %s', (_, changes, message) => {
    const first = carrierWith({ id: 'first', questions: [{ ask: shared.employees }] });
    expect(() => register([first, carrierWith(changes)])).toThrow(message);
  });
});

describe('register: cover', () => {
  const none = { status: 'not_included' } as const;
  const stated = <V>(value: V) => ({ status: 'stated', value }) as const;
  const noSpoilage = { ...cover, spoilage: none, spoilage_deductible: none };
  const adds = (sets: Endorsement['sets']): Endorsement => ({
    id: 'extra',
    label: 'Extra',
    sets,
    priceCents: 1_00,
  });

  it.each<[string, Partial<Carrier>]>([
    ['a term that is unknown', { cover: { ...cover, spoilage_deductible: { status: 'unknown' } } }],
    ['no cover and no term', { cover: noSpoilage }],
    ['a deductible of nothing', { cover: { ...cover, spoilage_deductible: stated(0) } }],
    [
      'an endorsement that adds a cover with its term',
      {
        cover: noSpoilage,
        endorsements: [adds({ spoilage: stated(5_000_00), spoilage_deductible: stated(500_00) })],
      },
    ],
  ])('accepts %s', (_, changes) => {
    expect(() => register([carrierWith(changes)])).not.toThrow();
  });

  it.each<[string, Partial<Carrier>, string]>([
    [
      'a cover without its term',
      { cover: { ...cover, spoilage_deductible: none } },
      'Plain: "spoilage_deductible" is not included, but a cover it belongs to may be',
    ],
    [
      'a cover that may exist without its term',
      { cover: { ...cover, spoilage: { status: 'unknown' }, spoilage_deductible: none } },
      '"spoilage_deductible" is not included',
    ],
    [
      'cover from an answer without its term',
      {
        questions: [{ ask: shared.contents_value }],
        cover: {
          ...cover,
          contents: { status: 'from_answer', question: 'contents_value' },
          valuation: none,
          off_premises_property: none,
          equipment_breakdown: none,
          water_backup: none,
        },
      },
      '"valuation" is not included',
    ],
    [
      'an endorsement that adds a cover without its term',
      { cover: noSpoilage, endorsements: [adds({ spoilage: stated(5_000_00) })] },
      'with "extra", "spoilage_deductible" is not included',
    ],
    ['a limit of 0', { cover: { ...cover, cyber: stated(0) } }, '"cyber" states a limit of 0'],
    [
      'a limit of 0 in an endorsement',
      { endorsements: [adds({ cyber: stated(0) })] },
      'with "extra", "cyber" states a limit of 0',
    ],
    ['a limit that is not whole', { cover: { ...cover, cyber: stated(0.5) } }, '"cyber" states'],
    ['a negative deductible', { cover: { ...cover, spoilage_deductible: stated(-1) } }, 'states'],
  ])('refuses %s', (_, changes, message) => {
    expect(() => register([carrierWith(changes)])).toThrow(message);
  });

  it.each(['a.b', '$set', 'A b', '__proto__'])('refuses "%s" as an id', (id) => {
    expect(() => register([carrierWith({ id })])).toThrow('must be like "northgale"');
    const endorsements = [{ ...adds({ cyber: stated(1_00) }), id }];
    expect(() => register([carrierWith({ endorsements })])).toThrow('must be like "spoilage_25k"');
  });

  it('refuses two endorsements with one id', () => {
    const endorsements = [adds({ cyber: stated(1_00) }), adds({ cyber: stated(2_00) })];
    expect(() => register([carrierWith({ endorsements })])).toThrow(
      'two endorsements have the id "extra"',
    );
  });

  it.each([Number.NaN, Infinity, -1, 0.5])('refuses prices of %d', (cents) => {
    const refuses = (changes: Partial<Carrier>, message: string) => {
      expect(() => register([carrierWith(changes)])).toThrow(message);
    };
    refuses({ rating: { ...rating, baseCents: cents } }, 'the base premium');
    refuses({ rating: { ...rating, minimumCents: cents } }, 'the minimum premium');
    refuses({ endorsements: [{ ...adds({}), priceCents: cents }] }, 'the price of "extra"');
    refuses(
      {
        questions: [{ ask: shared.annual_sales }],
        rating: { ...rating, perThousand: [{ label: 'Sales', question: 'annual_sales', cents }] },
      },
      'the rate "Sales"',
    );
    refuses(
      {
        questions: [{ ask: shared.employees }],
        declines: [{ when: { question: 'employees', atLeast: cents }, reason: 'No.' }],
      },
      'a condition on "employees"',
    );
  });

  it.each([Number.NaN, Infinity])('refuses an adjustment of %d percent', (percent) => {
    const adjustments = [{ label: 'Odd', when: { question: 'rents_premises', is: true }, percent }];
    expect(() => register([carrierWith({ rating: { ...rating, adjustments } })])).toThrow(
      'the adjustment "Odd"',
    );
  });
});

describe('register: questions', () => {
  const ask = (changes: Partial<Question>): Carrier =>
    carrierWith({ questions: [{ ask: { ...shared.takes_cards, ...changes } as Question }] });

  it.each<[string, readonly { from: number; answer: boolean | string }[]]>([
    ['no bands', []],
    ['bands that do not start at 0', [{ from: 1, answer: true }]],
    [
      'bands out of order',
      [
        { from: 0, answer: false },
        { from: 5, answer: true },
        { from: 2, answer: false },
      ],
    ],
    [
      'two bands from the same number',
      [
        { from: 0, answer: false },
        { from: 0, answer: true },
      ],
    ],
    [
      'a band that starts at NaN',
      [
        { from: 0, answer: false },
        { from: Number.NaN, answer: true },
      ],
    ],
    ['an answer that does not fit', [{ from: 0, answer: 'no' }]],
  ])('refuses %s', (_, bands) => {
    expect(() => register([ask({ derivedFrom: { question: 'employees', bands } })])).toThrow(
      'the bands of "takes_cards"',
    );
  });

  it('refuses a detailed question that is itself worked out from another', () => {
    const derivedFrom = (question: string, answer: boolean | number) => ({
      question,
      bands: [{ from: 0, answer }],
    });
    const carrier = carrierWith({
      questions: [
        { ask: shared.annual_sales },
        { ask: { ...shared.employees, derivedFrom: derivedFrom('annual_sales', 1) } },
        { ask: { ...shared.takes_cards, derivedFrom: derivedFrom('employees', true) } },
      ],
    });
    expect(() => register([carrier])).toThrow('"takes_cards" needs a number from "employees"');
  });

  it.each(['ok', 'a1_b', 'q'.repeat(64), '', 'q'.repeat(65), 'Has space', 'UPPER', '1st', 'é'])(
    'treats the question id "%s" as answersSchema does',
    (id) => {
      const answers = Object.fromEntries([[id, true]]);
      const accepted = answersSchema.safeParse(answers).success;
      if (accepted) expect(() => register([ask({ id })])).not.toThrow();
      else expect(() => register([ask({ id })])).toThrow(`the question id "${id}"`);
    },
  );
});

it('accepts carriers whose conditions point at each other, and merge settles them', () => {
  const follow = (id: string, first: Carrier['questions'][number]['ask'], then: typeof first) =>
    carrierWith({
      id,
      questions: [
        { ask: first },
        { ask: then, when: { question: first.id, is: true }, because: 'Because' },
      ],
    });
  const pair = register([
    follow('a', shared.deep_frying, shared.takes_cards),
    follow('b', shared.takes_cards, shared.deep_frying),
  ]);
  const form = merge(pair, { deep_frying: false, takes_cards: true });
  expect(form.answers).toEqual({ deep_frying: false, takes_cards: true });
  expect(form.questions.find(({ question }) => question.id === 'takes_cards')?.neededBy).toEqual([
    'b',
  ]);
});
