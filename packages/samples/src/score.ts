import type { Extracted } from '@parity/contracts';
import { itemIds, type Policy, type Value } from '@parity/coverage';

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

const same = (a: Value, b: Value) =>
  a.status === b.status && (a.status !== 'stated' || b.status !== 'stated' || a.value === b.value);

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
