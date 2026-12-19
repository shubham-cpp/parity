import { businessFrom, carriers, juniperStreetBakery, merge, quote } from '@parity/carriers';
import {
  blocksBinding,
  compare,
  labelOf,
  quoteText,
  describe,
  type ItemId,
} from '@parity/coverage';

/** What the start page shows: what happens to one client's coverage with one quote. */
export interface ExampleResult {
  business: string;
  todayCents: number;
  /** With what was restored. */
  quoteCents: number;
  items: {
    itemId: ItemId;
    label: string;
    today: string;
    offered: string;
    restoredTo: string | null;
  }[];
}

/**
 * The bakery with the quote that the demo is about, worked out with the same code as in the API. Vite
 * runs this when it builds the app, so the page never waits for it and gets no carrier's rules.
 */
export function exampleResult(): ExampleResult {
  const { name, answers, currentPolicy, currentPremiumCents } = juniperStreetBakery;
  const carrier = carriers.find(({ id }) => id === 'northgale');
  if (!carrier) throw new Error('The carrier of the example is gone');
  const form = merge(carriers, answers);
  const compared = (endorsements: string[]) => {
    const quoted = quote(carrier, form, { endorsements });
    if (quoted.status !== 'quoted') throw new Error('The example has no quote');
    return {
      cover: quoted.cover,
      premiumCents: quoted.premiumCents,
      worse: compare(currentPolicy, quoted.cover, businessFrom(answers)).filter(({ result }) =>
        blocksBinding(result),
      ),
    };
  };
  const bare = compared([]);
  const chosen = compared(['spoilage_50k', 'property_deductible_1k']);
  const items = bare.worse.map(({ itemId, current, quote }) => ({
    itemId,
    label: labelOf(itemId),
    today: describe(itemId, current),
    offered: quoteText(itemId, quote),
    restoredTo: chosen.worse.some((finding) => finding.itemId === itemId)
      ? null
      : describe(itemId, chosen.cover[itemId]),
  }));
  return {
    business: name,
    todayCents: currentPremiumCents,
    quoteCents: chosen.premiumCents,
    // What is still lost comes first.
    items: items.sort((a, b) => Number(a.restoredTo !== null) - Number(b.restoredTo !== null)),
  };
}
