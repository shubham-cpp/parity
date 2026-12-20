import type { ExtractedItem, PolicyItems } from '@parity/contracts';
import { itemIds, type ItemId, type Value } from '@parity/coverage';
import { describe, expect, it } from 'vitest';
import { groupsOf, shownOrder, standsIn } from './written-same';

const stated = (value: number | string | boolean) => ({ status: 'stated', value }) as Value;

describe('whether the words hold the value', () => {
  it.for<[string, ItemId, Value]>([
    ['Medical expenses $5,000', 'medical_expenses', stated(5_000_00)],
    ['Contents $150,000.00', 'contents', stated(150_000_00)],
    ['up to $1000.', 'property_deductible', stated(1_000_00)],
    ['We pay $5,000, and no more.', 'medical_expenses', stated(5_000_00)],
    ['A limit of $\n25,000 applies', 'water_backup', stated(25_000_00)],
    ['Property deductible $0', 'property_deductible', stated(0)],
    ['up to 12 months', 'business_income', stated(12)],
    ['Waiting period 72 hours', 'business_income_waiting_period', stated(72)],
    ['valued at replacement\ncost.', 'valuation', stated('replacement_cost')],
    ['Equipment breakdown Covered', 'equipment_breakdown', stated(true)],
  ])('%s: yes', ([text, itemId, value]) => {
    expect(standsIn(text, itemId, value)).toBe(true);
  });

  it.for<[string, ItemId, Value]>([
    ['Limit $1,000,000', 'property_deductible', stated(1_000_00)],
    ['Limit $1,000,000', 'contents', stated(1_00)],
    ['Limit $21,000', 'property_deductible', stated(1_000_00)],
    ['Limit $1,000.50', 'property_deductible', stated(1_000_00)],
    ['Limit $1 million', 'each_occurrence', stated(1_000_000_00)],
    ['Limit $1 million', 'each_occurrence', stated(1_00)],
    ['Limit $2M', 'general_aggregate', stated(2_00)],
    ['Limit $10K', 'employee_dishonesty', stated(10_00)],
    ['Limit $1.5 million', 'each_occurrence', stated(1_00)],
    ['Form 5000', 'medical_expenses', stated(5_000_00)],
    ['twelve (12) consecutive months', 'business_income', stated(12)],
    ['112 months', 'business_income', stated(12)],
    ['no longer than one year', 'business_income', stated(12)],
    ['Starts after 3 days', 'business_income_waiting_period', stated(72)],
    ['1,072 hours', 'business_income_waiting_period', stated(72)],
    ['Actual cash value', 'valuation', stated('replacement_cost')],
    ['RC', 'valuation', stated('replacement_cost')],
    ['Equipment breakdown Included', 'equipment_breakdown', stated(true)],
    ['Equipment breakdown Not covered', 'equipment_breakdown', stated(true)],
    ['Not valued at replacement cost', 'valuation', stated('replacement_cost')],
    ['Cyber incident Not covered', 'cyber', { status: 'not_included' }],
    ['Cyber incident', 'cyber', { status: 'unknown' }],
  ])('%s: no', ([text, itemId, value]) => {
    expect(standsIn(text, itemId, value)).toBe(false);
  });
});

describe('the two groups', () => {
  const pages = ['Anything $5,000'];
  const same: ExtractedItem = {
    value: stated(5_000_00),
    failure: null,
    claimed: null,
    source: { page: 1, start: 0, end: 15 },
    extra: [],
    named: true,
    mentions: [],
  };
  const unread: ExtractedItem = {
    ...same,
    value: { status: 'unknown' },
    failure: 'not_found',
    source: null,
  };
  /** Nothing was found apart from medical expenses. */
  const policy = (medical: object) => ({
    pages,
    items: Object.fromEntries(
      itemIds.map((itemId) => [
        itemId,
        { ...(itemId === 'medical_expenses' ? { ...same, ...medical } : unread), confirmed: null },
      ]),
    ) as unknown as PolicyItems,
  });
  const mention = { page: 1, start: 0, end: 8 };

  it.for<[string, object, boolean]>([
    ['the value as it is written', {}, true],
    ['another line that changes nothing', { mentions: [{ ...mention, mayChange: false }] }, true],
    [
      'a value that is confirmed',
      { confirmed: { value: stated(7_00), how: 'corrected', at: '' } },
      true,
    ],
    ['a line that may change it', { mentions: [{ ...mention, mayChange: true }] }, false],
    ['something else on its line', { extra: ['NM 10'] }, false],
    ['a line that does not name it', { named: false }, false],
    ['a failure', { failure: 'wrong_page' }, false],
    ['no source', { source: null }, false],
    ['a source that is not there', { source: { page: 9, start: 0, end: 15 } }, false],
    ['a converted value', { value: stated(6_000_00) }, false],
    ['nothing covered', { value: { status: 'not_included' } }, false],
  ])('%s', ([, medical, isSame]) => {
    const view = policy(medical);
    expect(groupsOf(view).same).toEqual(isSame ? ['medical_expenses'] : []);
    expect(groupsOf(view).closer).toEqual(
      itemIds.filter((itemId) => !isSame || itemId !== 'medical_expenses'),
    );
  });

  it('keeps the order of the catalogue in each group, closer looks first', () => {
    const order = shownOrder(policy({}) as unknown as Parameters<typeof shownOrder>[0]);
    expect(order.at(-1)).toBe('medical_expenses');
    expect(order.slice(0, -1)).toEqual(itemIds.filter((itemId) => itemId !== 'medical_expenses'));
  });
});
