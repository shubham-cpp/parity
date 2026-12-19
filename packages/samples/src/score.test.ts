import type { Extracted } from '@parity/contracts';
import { itemIds, type Policy } from '@parity/coverage';
import { expect, it } from 'vitest';
import { count, judge } from './score.js';

it('counts each item once, and wrong readings apart from right ones', () => {
  const unknown = { status: 'unknown' } as const;
  const amount = (value: number) => ({ status: 'stated', value }) as const;
  const answers = {
    ...Object.fromEntries(itemIds.map((itemId) => [itemId, amount(5)])),
    cyber: unknown,
    spoilage: unknown,
  } as unknown as Policy;
  const item = { flag: null, claimed: null, source: null, mentions: [] };
  const extracted = {
    ...Object.fromEntries(itemIds.map((itemId) => [itemId, { ...item, value: amount(5) }])),
    each_occurrence: { ...item, value: amount(5), flag: 'other_words' },
    general_aggregate: { ...item, value: unknown, flag: 'wrong_page', claimed: amount(5) },
    products_aggregate: { ...item, value: unknown, flag: 'not_found' },
    cyber: { ...item, value: unknown, flag: 'not_found' },
    spoilage: { ...item, value: amount(1) },
    contents: { ...item, value: amount(1), flag: 'mentioned_elsewhere' },
    valuation: { ...item, value: unknown, flag: 'not_supported' },
  } as unknown as Extracted;

  expect(count(judge(extracted, answers))).toEqual({
    checked: 11,
    look: 1,
    failed: 1,
    'not found': 1,
    'rightly unknown': 1,
    'wrong, checked': 1,
    'wrong, look': 1,
    'wrong, failed': 1,
  });
});
