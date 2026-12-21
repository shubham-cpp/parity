import { brindlemoor } from './definitions/brindlemoor.js';
import { ferrowick } from './definitions/ferrowick.js';
import { northgale } from './definitions/northgale.js';
import { quote } from './index.js';
import type { Carrier, Form, Quote, QuoteResult } from './index.js';

/**
 * The carriers the tests know by heart. Not the registry, so that registering another carrier does
 * not change what these tests expect.
 */
export const carriers: readonly Carrier[] = [northgale, brindlemoor, ferrowick];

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

export const quoteAll = (quoting: readonly Carrier[], form: Form): QuoteResult[] =>
  quoting.map((carrier) => quote(carrier, form));

export function carrierCalled(id: string): Carrier {
  const carrier = carriers.find((each) => each.id === id);
  if (!carrier) throw new Error(`No carrier ${id}`);
  return carrier;
}

export function quoted(result: QuoteResult | undefined): Quote {
  if (result?.status !== 'quoted') throw new Error(`Expected a quote: ${JSON.stringify(result)}`);
  return result;
}
