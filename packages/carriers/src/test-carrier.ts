import { carriers, type Carrier, type Quote, type QuoteResult } from './index.js';
import { northgale } from './definitions/northgale.js';

/** A carrier with no questions and a premium of $100, to be changed by each test. */
export const carrierWith = (changes: Partial<Carrier>): Carrier => ({
  id: 'plain',
  name: 'Plain',
  questions: [],
  declines: [],
  cover: { ...northgale.cover, contents: { status: 'stated', value: 50_000_00 } },
  endorsements: [],
  rating: { baseCents: 100_00, perThousand: [], adjustments: [], minimumCents: 0 },
  ...changes,
});

export function carrierCalled(id: string): Carrier {
  const carrier = carriers.find((each) => each.id === id);
  if (!carrier) throw new Error(`No carrier ${id}`);
  return carrier;
}

export function quoted(result: QuoteResult | undefined): Quote {
  if (result?.status !== 'quoted') throw new Error(`Expected a quote: ${JSON.stringify(result)}`);
  return result;
}
