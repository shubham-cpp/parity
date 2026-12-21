import type { Extracted, ExtractedItem, Failure } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import type { Policy, Value } from '@parity/coverage';
import { expect, it } from 'vitest';

import { count, judge } from './score.js';

it('counts each item once, and wrong readings apart from right ones', () => {
  const unknown = { status: 'unknown' } as const;
  const amount = (value: number) => ({ status: 'stated', value }) as const;
  const answers = {
    ...Object.fromEntries(itemIds.map((itemId) => [itemId, amount(5)])),
    cyber: unknown,
    spoilage: unknown,
  } as Policy;
  const notes = { source: null, extra: [], named: true, mentions: [] };
  const read = (value: Value): ExtractedItem => ({ value, failure: null, claimed: null, ...notes });
  const refused = (failure: Failure, claimed: Value | null): ExtractedItem => ({
    value: unknown,
    failure,
    claimed,
    ...notes,
  });
  const extracted = {
    ...Object.fromEntries(itemIds.map((itemId) => [itemId, read(amount(5))])),
    general_aggregate: refused('wrong_page', amount(5)),
    products_aggregate: refused('not_found', null),
    cyber: refused('not_found', null),
    spoilage: read(amount(1)), // a value for something the policy does not state
    contents: read(amount(1)),
    valuation: refused('not_supported', null),
  } as Extracted;

  expect(count(judge(extracted, answers))).toEqual({
    'read right': 12,
    'right, refused': 1,
    'not found': 1,
    'rightly unknown': 1,
    'wrong, shown': 2,
    'wrong, refused': 1,
  });
});
