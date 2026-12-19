import type { Extracted } from '@parity/contracts';
import { itemIds, type ItemId, type Policy, type Value } from '@parity/coverage';

/** What became of one item. The first four are right readings, or none at all. */
export const outcomes = [
  'checked', // right, and may be confirmed together
  'look', // right, and the agent has to look at it
  'failed', // right, but refused by the source check
  'not found', // the policy states it, and the reading found nothing
  'rightly unknown', // the policy does not state it, and the reading says so
  'wrong, checked', // the outcome that must never happen
  'wrong, look', // the agent sees it with the reason, and can correct it
  'wrong, failed', // refused by the source check
] as const;
export type Outcome = (typeof outcomes)[number];

export interface Judged {
  itemId: ItemId;
  outcome: Outcome;
  expected: Value;
  /** What the model said. Null when it said nothing that fits the item. */
  said: Value | null;
  flag: string | null;
}

const same = (a: Value, b: Value) =>
  a.status === b.status && (a.status !== 'stated' || b.status !== 'stated' || a.value === b.value);

export function judge(extracted: Extracted, answers: Policy): Judged[] {
  return itemIds.map((itemId) => {
    const { value, claimed, flag } = extracted[itemId];
    const expected = answers[itemId];
    const said = flag === 'not_found' ? null : value.status === 'unknown' ? claimed : value;
    const result = (outcome: Outcome) => ({ itemId, outcome, expected, said, flag });
    if (flag === 'not_found') {
      return result(expected.status === 'unknown' ? 'rightly unknown' : 'not found');
    }
    const group = value.status === 'unknown' ? 'failed' : flag ? 'look' : 'checked';
    return result(said && same(said, expected) ? group : `wrong, ${group}`);
  });
}

export const count = (judged: readonly Judged[]): Record<Outcome, number> =>
  Object.fromEntries(
    outcomes.map((outcome) => [outcome, judged.filter((item) => item.outcome === outcome).length]),
  ) as Record<Outcome, number>;
