import { compare, itemIds } from '@parity/coverage';
import type { Policy } from '@parity/coverage';
import { describe, expect, it } from 'vitest';

import { answersSchema, findingSchema, policySchema } from './index.js';

const unknown = { status: 'unknown' };
const blank = Object.fromEntries(itemIds.map((itemId) => [itemId, unknown]));
const accepts = (itemId: string, value: unknown) =>
  policySchema.safeParse({ ...blank, [itemId]: value }).success;

describe('policySchema', () => {
  it.each([
    ['spoilage', 50_000_00],
    ['spoilage', 1_000_000_000_00],
    ['property_deductible', 0],
    ['business_income', 12],
    ['business_income_waiting_period', 0],
    ['business_income_waiting_period', 12],
    ['business_income', 120],
    ['business_income_waiting_period', 8_760],
    ['valuation', 'replacement_cost'],
    ['equipment_breakdown', true],
  ])('accepts a stated %s of %s', (itemId, value) => {
    expect(accepts(itemId, { status: 'stated', value })).toBe(true);
  });

  it.each([
    ['spoilage', 1_000_000_000_01], // one cent above the most that anybody can enter
    ['property_deductible', 1_000_000_000_01],
    ['spoilage', 0], // that is `not_included`
    ['spoilage', -1],
    ['spoilage', 10.5],
    ['spoilage', '50000'],
    ['property_deductible', -1],
    ['business_income', 0],
    ['business_income', 121],
    ['business_income_waiting_period', 8_761],
    ['business_income_waiting_period', -1],
    ['business_income_waiting_period', '24_hours'],
    ['valuation', 'market_value'],
    ['valuation', 1],
    ['equipment_breakdown', false], // that is `not_included`
  ])('rejects a stated %s of %s', (itemId, value) => {
    expect(accepts(itemId, { status: 'stated', value })).toBe(false);
  });

  it('keeps unknown and not included apart, and lets neither carry a value', () => {
    expect(policySchema.parse({ ...blank, cyber: { status: 'not_included' } }).cyber).toEqual({
      status: 'not_included',
    });
    expect(accepts('cyber', { status: 'unknown', value: 1 })).toBe(false);
    expect(accepts('cyber', { status: 'not_included', value: 1 })).toBe(false);
    expect(accepts('cyber', { status: 'stated' })).toBe(false);
  });

  it('rejects a policy with an item missing or an item it does not know', () => {
    const { cyber: _, ...rest } = blank;
    expect(policySchema.safeParse(rest).success).toBe(false);
    expect(accepts('earthquake', unknown)).toBe(false);
  });
});

describe('findingSchema', () => {
  const policy = policySchema.parse(blank) satisfies Policy;
  const findings = compare(policy, policy, {});

  it('accepts what compare returns, unchanged', () => {
    for (const finding of findings) expect(findingSchema.parse(finding)).toEqual(finding);
  });

  it.each(['current', 'quote'])('rejects a %s value that belongs to another item', (side) => {
    const value = { status: 'stated', value: 'replacement_cost' };
    const finding = { ...findings[0], itemId: 'spoilage', [side]: value };
    expect(findingSchema.safeParse(finding).success).toBe(false);
  });
});

describe('answersSchema', () => {
  it.each<[unknown, boolean]>([
    [{ takes_cards: true, annual_sales: 620_000_00, business_type: 'bakery' }, true],
    [{}, true],
    [{ annual_sales: 10.5 }, false],
    [{ annual_sales: -1 }, false],
    [{ annual_sales: null }, false],
    [{ annual_sales: 1_000_000_000_00 }, true],
    [{ annual_sales: 1_000_000_000_01 }, false],
    [{ business_type: 'x'.repeat(100) }, true],
    [{ business_type: 'x'.repeat(101) }, false],
    [{ ['q'.repeat(64)]: true }, true],
    [{ ['q'.repeat(65)]: true }, false],
    [{ 'Not an id': true }, false],
    [Object.fromEntries(Array.from({ length: 100 }, (_, n) => [`q${String(n)}`, true])), true],
    [Object.fromEntries(Array.from({ length: 101 }, (_, n) => [`q${String(n)}`, true])), false],
    [[], false],
  ])('%j: %s', (answers, expected) => {
    expect(answersSchema.safeParse(answers).success).toBe(expected);
  });
});
