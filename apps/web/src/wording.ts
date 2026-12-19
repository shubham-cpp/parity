import {
  catalogue,
  type CoverageItem,
  type Finding,
  type ItemId,
  type Result,
  type Value,
} from '@parity/coverage';

/* Words for the pages of both the agent and the client. */

const dollarFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  trailingZeroDisplay: 'stripIfInteger',
});

export const dollars = (cents: number) => dollarFormat.format(cents / 100);

/** Says that an item is not there. A deductible or waiting period is not something one is covered for. */
export const notIncludedLabel = (itemId: ItemId) =>
  'termOf' in catalogue[itemId] ? 'Does not apply' : 'Not covered';

export function describe(itemId: ItemId, value: Value): string {
  if (value.status === 'unknown') return 'Unknown';
  if (value.status === 'not_included') return notIncludedLabel(itemId);
  const item: CoverageItem = catalogue[itemId];
  switch (item.type) {
    case 'money':
      return dollars(Number(value.value));
    case 'months':
      return value.value === 1 ? '1 month' : `${value.value} months`;
    case 'hours':
      return value.value === 1 ? '1 hour' : `${value.value} hours`;
    case 'choice':
      return item.worstToBest.find((choice) => choice.value === value.value)?.label ?? '';
    case 'included':
      return 'Covered';
  }
}

/** The result in words, with the kind of mark beside it. Better is not "good": it may cost more. */
export const resultText: Record<Result, { label: string; tone: 'good' | 'bad' | 'unknown' }> = {
  lost: { label: 'Lost', tone: 'bad' },
  reduced: { label: 'Reduced', tone: 'bad' },
  unclear: { label: 'Unclear', tone: 'unknown' },
  gained: { label: 'New coverage', tone: 'good' },
  improved: { label: 'Better', tone: 'good' },
  same: { label: 'No difference', tone: 'good' },
  not_applicable: { label: 'Does not apply', tone: 'unknown' },
};

/** For a deductible or a waiting period, "reduced" alone would sound like good news. */
export function resultLabel(itemId: ItemId, result: Result): string {
  const isWorse = result === 'reduced';
  if (!isLowerBetter(itemId) || !(isWorse || result === 'improved'))
    return resultText[result].label;
  if (catalogue[itemId].type === 'money') return isWorse ? 'Higher deductible' : 'Lower deductible';
  return isWorse ? 'Longer wait' : 'Shorter wait';
}

export const isLowerBetter = (itemId: ItemId) => {
  const item: CoverageItem = catalogue[itemId];
  return 'better' in item && item.better === 'lower';
};

/** A quote's price beside what the client pays now. It does not say that less is better. */
export function differenceText(cents: number): string {
  if (cents === 0) return 'The same price as today';
  return `${dollars(Math.abs(cents))} ${cents < 0 ? 'less' : 'more'} than today`;
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** "A", "A and B" or "A, B, and C". */
export const listOf = (words: readonly string[]) =>
  new Intl.ListFormat('en-US', { type: 'conjunction' }).format(words);

export const dateTime = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

export const isWorse = (result: Result) => result === 'lost' || result === 'reduced';

/** The price of an offer, said to the client. */
export function offerPrice({
  premiumCents,
  currentPremiumCents,
}: {
  premiumCents: number;
  currentPremiumCents: number | null;
}): string {
  if (currentPremiumCents === null) return `You would pay ${dollars(premiumCents)} a year`;
  const difference = premiumCents - currentPremiumCents;
  if (difference === 0) return 'You would pay the same as today';
  return `You would pay ${dollars(Math.abs(difference))} ${difference < 0 ? 'less' : 'more'} a year`;
}

/** An accepted item in one line, e.g. "$25,000 before, not covered now". */
export function offerFacts({ itemId, current, quote }: Finding): string {
  const before =
    current.status === 'unknown'
      ? 'The old policy did not say'
      : `${describe(itemId, current)} before`;
  const now = describe(itemId, quote);
  return `${before}, ${quote.status === 'stated' ? now : now.toLowerCase()} now`;
}
