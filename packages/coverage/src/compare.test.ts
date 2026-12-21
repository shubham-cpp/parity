import { describe, expect, it } from 'vitest';

import { catalogue, compare, itemIds } from './index.js';
import type { CoverageItem, ItemId, Policy, Result, Value } from './index.js';
import { policyWith, stated } from './test-policy.js';

const absent: Value = { status: 'not_included' };
const unknown: Value = { status: 'unknown' };

const findingFor = (itemId: ItemId, current: Policy, quote: Policy) => {
  const finding = compare(current, quote, {}).find((each) => each.itemId === itemId);
  if (!finding) throw new Error(`No finding for ${itemId}`);
  return finding;
};

const resultFor = (itemId: ItemId, current: Value, quote: Value) =>
  findingFor(itemId, policyWith({ [itemId]: current }), policyWith({ [itemId]: quote })).result;

describe('the catalogue', () => {
  it('has 18 items, each explained', () => {
    expect(itemIds).toHaveLength(18);
    for (const itemId of itemIds) expect(catalogue[itemId].explanation).toMatch(/\.$/);
  });
});

describe('compare: every result for every kind of value', () => {
  // A worse and a better value for one item of each kind.
  const kinds: [string, ItemId, Value, Value][] = [
    ['money, higher is better', 'cyber', stated(10_000_00), stated(50_000_00)],
    ['months', 'business_income', stated(6), stated(12)],
    ['choice', 'valuation', stated('actual_cash_value'), stated('replacement_cost')],
    ['hours, lower is better', 'business_income_waiting_period', stated(48), stated(12)],
    ['no waiting period', 'business_income_waiting_period', stated(24), stated(0)],
    ['deductible, lower is better', 'property_deductible', stated(2_500_00), stated(1_000_00)],
    ['deductible of nothing', 'spoilage_deductible', stated(500_00), stated(0)],
  ];

  describe.each(kinds)('%s', (_, itemId, worse, better) => {
    it.each<[Result, Value, Value]>([
      ['reduced', better, worse],
      ['improved', worse, better],
      ['same', better, better],
      ['unclear', unknown, better],
      ['unclear', better, unknown],
      ['unclear', unknown, unknown],
    ])('%s', (expected, current, quote) => {
      expect(resultFor(itemId, current, quote)).toBe(expected);
    });
  });

  // Terms of another cover are tested separately below: they cannot be absent on their own.
  it.each<[string, ItemId, Value]>([
    ['money', 'cyber', stated(50_000_00)],
    ['months', 'business_income', stated(12)],
    ['included', 'equipment_breakdown', stated(true)],
  ])('%s that is absent on one or both sides', (_, itemId, value) => {
    expect(resultFor(itemId, value, absent)).toBe('lost');
    expect(resultFor(itemId, absent, value)).toBe('gained');
    expect(resultFor(itemId, absent, absent)).toBe('same');
    expect(resultFor(itemId, value, value)).toBe('same');
    expect(resultFor(itemId, absent, unknown)).toBe('unclear');
    expect(resultFor(itemId, unknown, absent)).toBe('unclear');
    expect(resultFor(itemId, unknown, value)).toBe('unclear');
  });
});

describe('compare: a value it cannot read is unclear, never a pass', () => {
  it.each<[string, ItemId, unknown]>([
    ['a missing item', 'cyber', undefined],
    ['a missing amount', 'cyber', { status: 'stated' }],
    ['not a number', 'cyber', stated(Number.NaN)],
    ['a negative amount', 'cyber', stated(-1)],
    ['a fraction of a cent', 'cyber', stated(100.5)],
    ['an amount as text', 'cyber', stated('50000')],
    ['an unknown choice', 'valuation', stated('market_value')],
    ['"included: false"', 'equipment_breakdown', stated(false)],
    ['an unexpected status', 'cyber', { status: 'pending' }],
  ])('%s', (_, itemId, broken) => {
    expect(resultFor(itemId, broken as Value, broken as Value)).toBe('unclear');
    expect(resultFor(itemId, policyWith({})[itemId], broken as Value)).toBe('unclear');
    expect(resultFor(itemId, broken as Value, policyWith({})[itemId])).toBe('unclear');
  });
});

describe('compare: the terms of other covers', () => {
  // Written out rather than read from the catalogue, so a dependency cannot disappear unnoticed.
  const property: ItemId[] = [
    'contents',
    'off_premises_property',
    'equipment_breakdown',
    'water_backup',
  ];
  const terms: [ItemId, better: Value, worse: Value, covers: ItemId[]][] = [
    ['property_deductible', stated(500_00), stated(2_500_00), property],
    ['valuation', stated('replacement_cost'), stated('actual_cash_value'), property],
    ['business_income_waiting_period', stated(24), stated(72), ['business_income']],
    ['spoilage_deductible', stated(500_00), stated(1_000_00), ['spoilage']],
  ];
  const only = (covers: ItemId[], present: Partial<Record<ItemId, Value>>) => ({
    ...Object.fromEntries(covers.map((itemId) => [itemId, absent])),
    ...present,
  });

  it('are the only items that depend on another cover', () => {
    const items: Record<ItemId, CoverageItem> = catalogue;
    expect(itemIds.filter((itemId) => items[itemId].termOf)).toHaveLength(terms.length);
  });

  describe.each(terms)('%s', (itemId, better, worse, covers) => {
    it.each(covers)('is compared when %s is the only cover, or may be there', (cover) => {
      for (const value of [policyWith({})[cover], unknown]) {
        const present = only(covers, { [cover]: value });
        const current = policyWith({ ...present, [itemId]: better });
        expect(
          findingFor(itemId, current, policyWith({ ...present, [itemId]: worse })).result,
        ).toBe('reduced');
        expect(
          findingFor(itemId, current, policyWith({ ...present, [itemId]: absent })),
        ).toMatchObject({ result: 'unclear', quote: unknown });
      }
    });

    it('does not apply when either side has none of its covers', () => {
      const none = only(covers, {});
      for (const value of [better, worse, absent, unknown]) {
        const without = policyWith({ ...none, [itemId]: value });
        for (const [a, b] of [
          [policyWith({}), without],
          [without, policyWith({})],
          [without, without],
        ] as const) {
          expect(findingFor(itemId, a, b)).toMatchObject({
            result: 'not_applicable',
            materiality: 'low',
          });
        }
      }
    });
  });

  it('reports losing a cover once, and says why its deductible is not compared', () => {
    const without = policyWith({ spoilage: absent, spoilage_deductible: absent });
    expect(findingFor('spoilage', policyWith({}), without).result).toBe('lost');
    expect(findingFor('spoilage_deductible', policyWith({}), without).reason).toBe(
      'This only applies when both policies include spoilage.',
    );
    expect(findingFor('spoilage', without, policyWith({})).result).toBe('gained');
  });
});

describe('compare: the list', () => {
  const current = policyWith({
    water_backup: stated(25_000_00),
    spoilage: stated(50_000_00),
    cyber: absent,
    contents: stated(100_000_00),
    medical_expenses: stated(5_000_00),
    property_deductible: stated(1_000_00),
  });
  const quote = policyWith({
    water_backup: absent,
    spoilage: stated(10_000_00),
    cyber: stated(25_000_00),
    contents: unknown,
    medical_expenses: stated(10_000_00),
    property_deductible: stated(2_500_00),
  });
  const business = {
    keepsPerishableStock: true,
    keepsPropertyBelowGround: false,
    takesCardPayments: true,
  };

  it('starts with what blocks binding, then what matters most, then the worse result', () => {
    const findings = compare(current, quote, business);
    expect(
      findings
        .filter(({ result }) => result !== 'same')
        .map(({ result, materiality, itemId }) => [result, materiality, itemId]),
    ).toEqual([
      ['reduced', 'high', 'spoilage'],
      ['unclear', 'high', 'contents'],
      ['lost', 'medium', 'water_backup'],
      ['reduced', 'medium', 'property_deductible'],
      ['gained', 'high', 'cyber'],
      ['improved', 'low', 'medical_expenses'],
    ]);
    expect(findings.slice(6).every(({ result }) => result === 'same')).toBe(true);
  });

  it('does not depend on the order of the input', () => {
    const reversed = Object.fromEntries(Object.entries(quote).toReversed()) as Policy;
    expect(compare(current, reversed, business)).toEqual(compare(current, quote, business));
  });
});

// Many thousand pairs: a busy computer needs more than the usual 5 seconds.
describe('compare: properties that hold for any pair of policies', { timeout: 30_000 }, () => {
  const opposite: Record<Result, Result> = {
    lost: 'gained',
    gained: 'lost',
    reduced: 'improved',
    improved: 'reduced',
    unclear: 'unclear',
    same: 'same',
    not_applicable: 'not_applicable',
  };
  const policies = Array.from({ length: 60 }, (_, seed) => variedPolicy(seed));
  const pairs = policies.flatMap((a) => policies.map((b) => [a, b] as const));

  it('gives one finding per item', () => {
    for (const [a, b] of pairs) {
      expect(new Set(compare(a, b, {}).map(({ itemId }) => itemId)).size).toBe(itemIds.length);
    }
  });

  it('finds no difference between a policy and itself', () => {
    for (const policy of policies) {
      const found = new Set(compare(policy, policy, {}).map(({ result }) => result));
      expect(
        [...found].filter((result) => !['same', 'unclear', 'not_applicable'].includes(result)),
      ).toEqual([]);
    }
  });

  it('turns losses into gains when the sides are swapped', () => {
    for (const [a, b] of pairs) {
      const swapped = new Map(compare(b, a, {}).map((finding) => [finding.itemId, finding.result]));
      for (const { itemId, result } of compare(a, b, {})) {
        expect(swapped.get(itemId)).toBe(opposite[result]);
      }
    }
  });

  it('never calls an unknown value a loss, a gain or a change', () => {
    for (const [a, b] of pairs) {
      for (const { itemId, result } of compare(a, b, {})) {
        if (a[itemId].status === 'unknown' || b[itemId].status === 'unknown') {
          expect(['unclear', 'not_applicable']).toContain(result);
        }
      }
    }
  });

  /** Walks each item through its possible values at a different pace, so seeds mix every status. */
  function variedPolicy(seed: number): Policy {
    const entries = itemIds.map((itemId, index) => {
      const values = possibleValues(catalogue[itemId]);
      return [itemId, values[(seed * (index + 1) + index) % values.length]];
    });
    return Object.fromEntries(entries) as Policy;
  }

  function possibleValues(item: CoverageItem): Value[] {
    return [unknown, absent, ...statedOptions(item).map((value) => stated(value as never))];
  }

  function statedOptions(item: CoverageItem): unknown[] {
    if (item.type === 'choice') return item.worstToBest.map(({ value }) => value);
    if (item.type === 'included') return [true];
    return [1, 2, 3];
  }
});
