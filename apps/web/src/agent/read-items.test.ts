import type { Findings, Reason } from '@parity/contracts';
import type { ItemId } from '@parity/coverage';
import { itemIds } from '@parity/coverage';
import { describe, expect, it } from 'vitest';

import { alsoOnLine, groupsOf, shownOrder } from './read-items';

describe('what the line says', () => {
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
  /** Only medical expenses is written the same way. */
  // SAFETY: there is an entry for every item id.
  const items = Object.fromEntries(
    itemIds.map((itemId) => {
      const reasons: Reason[] = itemId === 'medical_expenses' ? [] : ['no_value'];
      return [itemId, { findings: { reasons, turnedBy: null } }];
    }),
  ) as Record<ItemId, { findings: Findings }>;

  it('keeps the order of the catalogue in each group, closer looks first', () => {
    const policy = { items };
    expect(groupsOf(policy).same).toEqual(['medical_expenses']);
    expect(shownOrder(policy)).toEqual([
      ...itemIds.filter((itemId) => itemId !== 'medical_expenses'),
      'medical_expenses',
    ]);
  });
});
