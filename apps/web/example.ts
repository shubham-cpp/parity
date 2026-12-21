import { businessFrom, carriers, juniperStreetBakery, merge, quote } from '@parity/carriers';
import { blocksBinding, compare, labelOf, quoteText, describe, itemIds } from '@parity/coverage';
import type { Finding, ItemId } from '@parity/coverage';

type Counts = Record<'lost' | 'reduced' | 'unclear' | 'improved' | 'gained', number>;

/** What the start page shows: what happens to one client's coverage with one quote. */
export interface ExampleResult {
  business: string;
  todayCents: number;
  /** With what was restored. */
  quoteCents: number;
  /** How many covers differ: in the quote as it came, and with what was restored. */
  bare: Counts;
  restored: Counts;
  total: number;
  items: {
    itemId: ItemId;
    label: string;
    today: string;
    offered: string;
    restoredTo: string | null;
  }[];
}

const countsOf = (findings: Finding[]): Counts => {
  const count = (wanted: keyof Counts) => findings.filter(({ result }) => result === wanted).length;
  return {
    lost: count('lost'),
    reduced: count('reduced'),
    unclear: count('unclear'),
    improved: count('improved'),
    gained: count('gained'),
  };
};

/**
 * The bakery with the quote that the demo is about, worked out with the same code as in the API.
 * Vite runs this when it builds the app, so the page never waits for it and gets no carrier's
 * rules.
 */
export function exampleResult(): ExampleResult {
  const { name, answers, currentPolicy, currentPremiumCents } = juniperStreetBakery;
  const carrier = carriers.find(({ id }) => id === 'northgale');
  if (!carrier) throw new Error('The carrier of the example is gone');
  const form = merge(carriers, answers);
  const compared = (endorsements: string[]) => {
    const quoted = quote(carrier, form, { endorsements });
    if (quoted.status !== 'quoted') throw new Error('The example has no quote');
    const findings = compare(currentPolicy, quoted.cover, businessFrom(answers));
    return {
      cover: quoted.cover,
      premiumCents: quoted.premiumCents,
      counts: countsOf(findings),
      worse: findings.filter(({ result }) => blocksBinding(result)),
    };
  };
  const bare = compared([]);
  const chosen = compared(['spoilage_50k', 'property_deductible_1k']);
  const items = bare.worse.map(({ itemId, current, quote: offered }) => ({
    itemId,
    label: labelOf(itemId),
    today: describe(itemId, current),
    offered: quoteText(itemId, offered),
    restoredTo: chosen.worse.some((finding) => finding.itemId === itemId)
      ? null
      : describe(itemId, chosen.cover[itemId]),
  }));
  return {
    business: name,
    todayCents: currentPremiumCents,
    quoteCents: chosen.premiumCents,
    bare: bare.counts,
    restored: chosen.counts,
    total: itemIds.length,
    // What is still lost comes first.
    items: items.toSorted((a, b) => Number(a.restoredTo !== null) - Number(b.restoredTo !== null)),
  };
}
