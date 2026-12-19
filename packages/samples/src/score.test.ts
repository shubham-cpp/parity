import type { Extracted } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import { expect, it } from 'vitest';
import { samples } from './index.js';
import { score } from './score.js';

it('counts each item once, and stopped mistakes apart', () => {
  const [bakery] = samples;
  if (!bakery) throw new Error('No samples');
  const { answers } = bakery;
  const perfect = Object.fromEntries(
    itemIds.map((itemId) => [
      itemId,
      { value: answers[itemId], flag: null, claimed: null, source: null },
    ]),
  ) as Extracted;
  expect(score(perfect, answers)).toEqual({
    right: 18,
    missed: 0,
    wrongAccepted: 0,
    wrongStopped: 0,
  });

  const item = { flag: null, claimed: null, source: null };
  const unknown = { status: 'unknown' } as const;
  const faulty: Extracted = {
    ...perfect,
    spoilage: { ...item, value: { status: 'stated', value: 1 } },
    cyber: { ...item, value: unknown },
    contents: { ...item, value: unknown, claimed: { status: 'stated', value: 1 } },
  };
  expect(score(faulty, answers)).toEqual({
    right: 15,
    missed: 2,
    wrongAccepted: 1,
    wrongStopped: 1,
  });
});
