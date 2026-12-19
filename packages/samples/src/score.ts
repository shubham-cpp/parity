import type { Extracted } from '@parity/contracts';
import { itemIds, type ItemId, type Policy, type Value } from '@parity/coverage';

/** What became of one item. */
export const outcomes = [
  'read right', // filled in, for a person to confirm
  'right, refused', // the source check refused a right value
  'not found', // the policy states it, and the reading found nothing
  'rightly unknown', // the policy does not state it, and the reading says so
  'wrong, shown', // filled in like a right value, so only a person can catch it
  'wrong, refused', // the source check refused it
] as const;
export type Outcome = (typeof outcomes)[number];

export interface Judged {
  itemId: ItemId;
  outcome: Outcome;
  expected: Value;
  /** What the model said. Null when it said nothing that fits the item. */
  said: Value | null;
  failure: string | null;
}

const same = (a: Value, b: Value) =>
  a.status === b.status && (a.status !== 'stated' || b.status !== 'stated' || a.value === b.value);

export function judge(extracted: Extracted, answers: Policy): Judged[] {
  return itemIds.map((itemId) => {
    const { value, claimed, failure } = extracted[itemId];
    const expected = answers[itemId];
    const said = failure ? claimed : value;
    const right = said && same(said, expected);
    let outcome: Outcome;
    if (failure === 'not_found') {
      outcome = expected.status === 'unknown' ? 'rightly unknown' : 'not found';
    } else if (failure) outcome = right ? 'right, refused' : 'wrong, refused';
    else outcome = right ? 'read right' : 'wrong, shown';
    return { itemId, outcome, expected, said, failure };
  });
}

export const count = (judged: readonly Judged[]): Record<Outcome, number> =>
  Object.fromEntries(
    outcomes.map((outcome) => [outcome, judged.filter((item) => item.outcome === outcome).length]),
  ) as Record<Outcome, number>;
