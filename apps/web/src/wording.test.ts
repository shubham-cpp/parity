import { expect, it } from 'vitest';

import { findingTone } from './wording';

const stated = (value: number) => ({ status: 'stated', value }) as const;
const finding = {
  itemId: 'property_deductible',
  result: 'reduced',
  materiality: 'high',
  reason: '',
} as const;

it('points up when a deductible is worse because it went up, and down when a limit fell', () => {
  expect(findingTone({ ...finding, current: stated(1000), quote: stated(2500) })).toBe('more');
  expect(findingTone({ ...finding, current: stated(50_000), quote: stated(10_000) })).toBe('less');
});
