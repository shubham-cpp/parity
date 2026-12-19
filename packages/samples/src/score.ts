import type { Extracted } from '@parity/contracts';
import { itemIds, type ItemId, type Policy, type Value } from '@parity/coverage';

export interface Score {
  /** The value is right. Saying "unknown" is right when the document does not tell. */
  right: number;
  /** The document gives a value, and the result is "unknown". The agent has to find it. */
  missed: number;
  /** A wrong value that passed the source check. The worst outcome. */
  wrongAccepted: number;
  /** A wrong value that the source check stopped. It also counts as right or missed. */
  wrongStopped: number;
}

/** One value that is not right, or that was stopped, for the list of failures. */
export interface Problem {
  itemId: ItemId;
  kind: 'missed' | 'wrong, accepted' | 'wrong, stopped';
  expected: Value;
  /** What the model said. Null when it said nothing that fits the item. */
  said: Value | null;
  flag: string | null;
}

const same = (a: Value, b: Value) =>
  a.status === b.status && (a.status !== 'stated' || b.status !== 'stated' || a.value === b.value);

export function problems(extracted: Extracted, answers: Policy): Problem[] {
  return itemIds.flatMap((itemId) => {
    const { value, claimed, flag } = extracted[itemId];
    const expected = answers[itemId];
    const stopped = claimed !== null && !same(claimed, expected);
    if (same(value, expected) && !stopped) return [];
    const accepted = value.status !== 'unknown';
    const kind = accepted ? 'wrong, accepted' : stopped ? 'wrong, stopped' : 'missed';
    return [{ itemId, kind, expected, said: accepted ? value : claimed, flag }];
  });
}

/** Each item is either right, missed or wrongly accepted. */
export function score(extracted: Extracted, answers: Policy): Score {
  const result: Score = { right: 0, missed: 0, wrongAccepted: 0, wrongStopped: 0 };
  for (const itemId of itemIds) {
    const { value, claimed } = extracted[itemId];
    if (same(value, answers[itemId])) result.right++;
    else if (value.status === 'unknown') result.missed++;
    else result.wrongAccepted++;
    if (claimed && !same(claimed, answers[itemId])) result.wrongStopped++;
  }
  return result;
}
