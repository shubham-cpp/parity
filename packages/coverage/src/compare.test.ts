import { describe, expect, it } from 'vitest';
import {
  catalogue,
  compare,
  itemIds,
  type CoverageItem,
  type ItemId,
  type Policy,
  type Result,
  type Value,
} from './index.js';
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
    [
      'choice, middle option',
      'business_income_waiting_period',
      stated('72_hours'),
      stated('24_hours'),
    ],
    ['choice, best option', 'business_income_waiting_period', stated('24_hours'), stated('none')],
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

describe('compare: the terms of another cover', () => {
  const covered = policyWith({ spoilage: stated(50_000_00), spoilage_deductible: stated(500_00) });
  const without = policyWith({ spoilage: absent, spoilage_deductible: absent });

  it('reports losing the cover once, not its deductible as well', () => {
    expect(findingFor('spoilage', covered, without).result).toBe('lost');
    expect(findingFor('spoilage_deductible', covered, without)).toMatchObject({
      result: 'same',
      materiality: 'low',
      reason: 'This only applies when both policies include spoilage.',
    });
  });

  it('does not report a deductible on newly gained cover as a loss', () => {
    expect(findingFor('spoilage', without, covered).result).toBe('gained');
    expect(findingFor('spoilage_deductible', without, covered).result).toBe('same');
  });

  it('does not ask for the deductible of a cover that is absent', () => {
    const noDeductibleGiven = policyWith({ spoilage: absent, spoilage_deductible: unknown });
    expect(findingFor('spoilage_deductible', covered, noDeductibleGiven).result).toBe('same');
  });

  it.each([
    ['present', stated(50_000_00)],
    ['unknown', unknown],
  ])('treats a missing deductible as unknown when the cover is %s', (_, spoilage) => {
    const quote = policyWith({ spoilage, spoilage_deductible: absent });
    expect(findingFor('spoilage_deductible', covered, quote)).toMatchObject({
      result: 'unclear',
      quote: { status: 'unknown' },
    });
  });

  it('only points at a cover that is not itself a term', () => {
    const items: Record<ItemId, CoverageItem> = catalogue;
    for (const { termOf } of Object.values(items)) {
      if (termOf) expect(items[termOf].termOf).toBeUndefined();
    }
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
      ['reduced', 'medium', 'property_deductible'],
      ['lost', 'low', 'water_backup'],
      ['gained', 'high', 'cyber'],
      ['improved', 'low', 'medical_expenses'],
    ]);
    expect(findings.slice(6).every(({ result }) => result === 'same')).toBe(true);
  });

  it('does not depend on the order of the input', () => {
    const reversed = Object.fromEntries(Object.entries(quote).reverse()) as unknown as Policy;
    expect(compare(current, reversed, business)).toEqual(compare(current, quote, business));
  });
});

describe('compare: properties that hold for any pair of policies', () => {
  const opposite: Record<Result, Result> = {
    lost: 'gained',
    gained: 'lost',
    reduced: 'improved',
    improved: 'reduced',
    unclear: 'unclear',
    same: 'same',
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
      expect([...found].filter((result) => result !== 'same' && result !== 'unclear')).toEqual([]);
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
          expect(['unclear', 'same']).toContain(result);
          // `same` is only possible for a term of a cover that one side does not have.
          if (result === 'same') expect(catalogue[itemId]).toHaveProperty('termOf');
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
    const options =
      item.type === 'choice'
        ? item.worstToBest.map(({ value }) => value)
        : item.type === 'included'
          ? [true]
          : [1, 2, 3];
    return [unknown, absent, ...options.map((value) => stated(value as never))];
  }
});
