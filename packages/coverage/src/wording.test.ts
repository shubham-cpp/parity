import { expect, it } from 'vitest';

import type { Finding } from './compare.js';
import { wordsOf } from './wording.js';

const base = { materiality: 'medium', reason: '', current: { status: 'unknown' } } as const;
const accepting = (finding: Pick<Finding, 'itemId' | 'result' | 'quote'>) =>
  wordsOf({ ...base, ...finding }).accepting;

it('says what accepting an unclear item means, for every kind of value', () => {
  const text = (itemId: Finding['itemId'], quote: Finding['quote']) =>
    accepting({ itemId, result: 'unclear', quote });
  expect(text('water_backup', { status: 'not_included' })).toBe(
    'Accepting means that you go without this, although you may have it today.',
  );
  expect(text('cyber', { status: 'stated', value: 25_000_00 })).toBe(
    'Accepting means that you take $25,000 without knowing whether that is worse than what you have today.',
  );
  expect(text('property_deductible', { status: 'not_included' })).toContain(
    'you take the new policy as it is without knowing',
  );
});

it('lets the values speak for themselves where both are known', () => {
  expect(
    accepting({ itemId: 'water_backup', result: 'lost', quote: { status: 'not_included' } }),
  ).toBeNull();
});
