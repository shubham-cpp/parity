import type { ExtractedItem, PolicyItems } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import type { ItemId, Value } from '@parity/coverage';
import { describe, expect, it } from 'vitest';

import { alsoOnLine, findingsOf, groupsOf, shownOrder, standsIn } from './written-same';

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
    ['Cyber incident Not covered', 'cyber', { status: 'not_included' }],
    ['Cyber incident', 'cyber', { status: 'unknown' }],
  ])('%s: no', ([text, itemId, value]) => {
    expect(standsIn(text, itemId, value)).toBe(false);
  });
});

describe('what a line says about its value', () => {
  const reasons = (itemId: ItemId, value: Value, quote: string, page = quote) => {
    const start = page.indexOf(quote);
    const item = { value, failure: null, claimed: null, extra: [], named: true, mentions: [] };
    const source = { page: 1, start, end: start + quote.length };
    return findingsOf(itemId, { ...item, source }, [page]).reasons;
  };
  const limit = stated(25_000_00);

  it.for<[string, ItemId, Value]>([
    ['Spoilage up to $25,000 is not covered.', 'spoilage', limit],
    ['Spoilage coverage of $25,000 is deleted.', 'spoilage', limit],
    ['We no longer pay $25,000 for spoilage.', 'spoilage', limit],
    ['We don’t pay $25,000 for spoilage.', 'spoilage', limit],
    ['We pay neither $25,000 nor less for spoilage.', 'spoilage', limit],
    ['The spoilage limit of $25,000 is void.', 'spoilage', limit],
    ['The limit for spoilage is reduced to $25,000.', 'spoilage', limit],
    ['Spoilage $25,000, only if listed', 'spoilage', limit],
    ["Equipment breakdown isn't covered.", 'equipment_breakdown', stated(true)],
    ['Equipment breakdown isn’t covered.', 'equipment_breakdown', stated(true)],
    ['Equipment breakdown cannot be covered.', 'equipment_breakdown', stated(true)],
    ['Covered without equipment breakdown', 'equipment_breakdown', stated(true)],
    ['Valuation: replacement cost is deleted.', 'valuation', stated('replacement_cost')],
    ['Damaged property isn’t valued at replacement cost.', 'valuation', stated('replacement_cost')],
  ])('can turn the value around: %s', ([text, itemId, value]) => {
    expect(reasons(itemId, value, text)).toEqual(['turned']);
  });

  it.for([
    ['in the rest of its line', 'Spoilage $25,000', 'Spoilage $25,000 was removed'],
    ['on the next line', 'Spoilage of $25,000', 'Spoilage of $25,000\nis not covered.\nOther'],
    ['on the line above', 'for spoilage $25,000', 'We do not pay\nfor spoilage $25,000'],
  ] as const)('reads the whole sentence: %s', ([, quote, page]) => {
    expect(reasons('spoilage', limit, quote, page)).toEqual(['turned']);
  });

  it.for([
    'Spoilage $5,000 $25,000',
    'Spoilage $25,000 $50,000',
    'Spoilage $25,000, $10,000 for ice cream',
    'Spoilage $25,000 or 2% of contents',
  ])('states another amount: %s', (text) => {
    expect(reasons('spoilage', limit, text)).toEqual(['other_amount']);
  });

  it.for([
    'Spoilage $25,000',
    'Spoilage NM 10 31 $25,000 $500 $210',
    'Spoilage $25,000 per occurrence Included',
    'We will pay no more than $25,000 for spoilage.',
    'For spoilage we pay $25,000, and no more.',
    'Spoilage $25,000\nWater backup Not covered',
  ])('is calm: %s', (text) => {
    expect(reasons('spoilage', limit, text.split('\n')[0] ?? '', text)).toEqual([]);
  });

  it.for<[string, string[], string[]]>([
    [
      'a form number and a premium',
      ['NM 20 01', 'per occurrence $890'],
      ['NM 20 01', 'per occurrence $890'],
    ],
    [
      'a form number in other words',
      ['form NM 10 20', '48 hours $120'],
      ['NM 10 20', '48 hours $120'],
    ],
    ['a short phrase', ['any one premises Included'], ['any one premises Included']],
    ['one word', ['Glass'], ['Glass']],
    ['the rest of a label', ['of business personal property'], []],
    ['the rest of a number', ['Up to twelve'], []],
    ['the rest of "not applicable"', ['applicable'], []],
    [
      'halves of sentences',
      [
        'A. We settle a loss to business personal property at',
        'Actual',
        'is the cost to replace the property less',
      ],
      [],
    ],
    ['an amount in half a sentence', ['is the most we pay, or $500'], ['$500']],
  ])('says what else is on the line: %s', ([, extra, shown]) => {
    expect(alsoOnLine(extra)).toEqual(shown);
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
    ) as PolicyItems,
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
    ['something else on its line', { extra: ['NM 10'] }, true],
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
    const order = shownOrder(policy({}) as Parameters<typeof shownOrder>[0]);
    expect(order.at(-1)).toBe('medical_expenses');
    expect(order.slice(0, -1)).toEqual(itemIds.filter((itemId) => itemId !== 'medical_expenses'));
  });
});
