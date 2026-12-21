import { describe, expect, it } from 'vitest';

import { cursorIn, groupDigits } from './amounts';

describe('groupDigits', () => {
  it.each([
    ['', ''],
    ['600', '600'],
    ['6000', '6,000'],
    ['60,0000', '600,000'],
    ['1,00', '100'],
    ['$1 250 000.5', '1,250,000.5'],
    ['1250.', '1,250.'],
    ['35k', '35k'],
    ['1.2.3', '1.2.3'],
    ['-5000', '-5000'],
  ])('turns %j into %j', (text, grouped) => {
    expect(groupDigits(text)).toBe(grouped);
  });
});

describe('cursorIn', () => {
  it.each([
    ['at the end', '6,000', '6000', false, 5],
    ['in the middle', '1,9234', '19', false, 3],
    ['at the start', '1,000', '', false, 0],
    ['before a comma that was deleted backwards', '1,000', '1', false, 1],
    ['after a comma that was deleted forwards', '1,000', '1', true, 2],
  ])('stays %s', (_, grouped, before, isForwards, at) => {
    expect(cursorIn(grouped, before, isForwards)).toBe(at);
  });
});
