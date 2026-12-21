import { compare } from '@parity/coverage';
import { expect, it } from 'vitest';

import { businessFrom, juniperStreetBakery, merge, register, shared } from './index.js';
import type { Carrier } from './index.js';
import { carriers, quoteAll } from './test-carrier.js';

// Everything a new carrier needs is in this object. No library code knows about it.
const fourth: Carrier = {
  id: 'fourth',
  name: 'Fourth',
  questions: [
    { ask: shared.contents_value },
    { ask: shared.keeps_perishables },
    {
      ask: {
        id: 'has_generator',
        text: 'Is there a backup generator?',
        clientText: 'Do you have a backup generator?',
        chapter: 'food',
        type: 'yes_no',
      },
      when: { question: 'keeps_perishables', is: true },
      because: 'Because there is refrigerated inventory',
    },
  ],
  declines: [
    { when: { question: 'has_generator', is: false }, reason: 'Fourth requires a generator.' },
  ],
  cover: {
    each_occurrence: { status: 'stated', value: 2_000_000_00 },
    general_aggregate: { status: 'stated', value: 4_000_000_00 },
    products_aggregate: { status: 'stated', value: 4_000_000_00 },
    damage_to_rented_premises: { status: 'stated', value: 100_000_00 },
    medical_expenses: { status: 'stated', value: 5_000_00 },
    hired_non_owned_auto: { status: 'stated', value: 1_000_000_00 },
    contents: { status: 'from_answer', question: 'contents_value' },
    valuation: { status: 'stated', value: 'actual_cash_value' },
    property_deductible: { status: 'stated', value: 1_000_00 },
    off_premises_property: { status: 'stated', value: 10_000_00 },
    business_income: { status: 'stated', value: 12 },
    business_income_waiting_period: { status: 'stated', value: 72 },
    spoilage: { status: 'stated', value: 50_000_00 },
    spoilage_deductible: { status: 'stated', value: 500_00 },
    equipment_breakdown: { status: 'not_included' },
    water_backup: { status: 'stated', value: 25_000_00 },
    employee_dishonesty: { status: 'stated', value: 25_000_00 },
    cyber: { status: 'not_included' },
  },
  endorsements: [],
  rating: {
    baseCents: 1_000_00,
    perThousand: [{ label: 'Contents', question: 'contents_value', cents: 5_00 }],
    adjustments: [],
    minimumCents: 0,
  },
};

const four = register([...carriers, fourth]);
const { answers, currentPolicy } = juniperStreetBakery;

it('adds its own question, and shares the ones others already ask', () => {
  const before = merge(carriers, answers).questions;
  const after = merge(four, answers).questions;
  expect(after).toHaveLength(before.length + 1);
  expect(after.at(-1)).toMatchObject({ question: { id: 'has_generator' }, neededBy: ['fourth'] });
  // It asks the simple question, and the detailed one another carrier needs answers it.
  expect(after.find(({ question }) => question.id === 'perishable_stock_value')?.neededBy).toEqual([
    'northgale',
    'brindlemoor',
    'ferrowick',
    'fourth',
  ]);
});

it('quotes, and is compared like any other', () => {
  const form = merge(four, { ...answers, has_generator: true });
  const result = quoteAll(four, form).at(-1);
  if (result?.status !== 'quoted') throw new Error('Expected a quote');
  expect(result.premiumCents).toBe(1_900_00);
  const losses = compare(currentPolicy, result.cover, businessFrom(form.answers)).filter(
    ({ result: outcome }) => outcome === 'lost' || outcome === 'reduced',
  );
  expect(losses.map(({ itemId }) => itemId)).toEqual(['equipment_breakdown', 'valuation']);
});

it('waits for its own answer and declines alone', () => {
  const three = quoteAll(carriers, merge(carriers, answers));
  const missing = quoteAll(four, merge(four, answers));
  expect(missing).toEqual([
    ...three,
    { status: 'incomplete', carrierId: 'fourth', missing: ['has_generator'] },
  ]);
  const declined = quoteAll(four, merge(four, { ...answers, has_generator: false }));
  expect(declined).toEqual([
    ...three,
    { status: 'declined', carrierId: 'fourth', reasons: ['Fourth requires a generator.'] },
  ]);
});
