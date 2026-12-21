import { catalogue } from './catalogue.js';
import type { CoverageItem, ItemId, Value } from './catalogue.js';
import type { Finding, Result } from './compare.js';
import { explanations } from './explanations.js';

/** Where US agents use another name than the one in the catalogue. */
const labels: Partial<Record<ItemId, string>> = {
  contents: 'Business personal property',
  off_premises_property: 'Off-premises property',
};

/** The name of an item on the screen. */
export const labelOf = (itemId: ItemId): string => labels[itemId] ?? catalogue[itemId].label;

const dollarFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  trailingZeroDisplay: 'stripIfInteger',
});

export const dollars = (cents: number) => dollarFormat.format(cents / 100);

/**
 * Says that an item is not there. A deductible or waiting period is not something one is covered
 * for.
 */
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

/** The client's own value in a comparison. The agent may have looked for it in vain. */
export const currentText = (itemId: ItemId, value: Value) =>
  value.status === 'unknown' ? 'The current policy does not say' : describe(itemId, value);

/** A value in a quote. The carrier may have left it out. */
export const quoteText = (itemId: ItemId, value: Value) =>
  value.status === 'unknown' ? 'Not stated' : describe(itemId, value);

/** Better is not "good": it may cost more. */
export const resultLabels: Record<Result, string> = {
  lost: 'Lost',
  reduced: 'Reduced',
  unclear: 'Unclear',
  gained: 'New coverage',
  improved: 'Better',
  same: 'No difference',
  not_applicable: 'Does not apply',
};

export const isLowerBetter = (itemId: ItemId) => {
  const item: CoverageItem = catalogue[itemId];
  return 'better' in item && item.better === 'lower';
};

/** For a deductible or a waiting period, "reduced" alone would sound like good news. */
export function resultLabel(itemId: ItemId, result: Result): string {
  const isWorse = result === 'reduced';
  if (!isLowerBetter(itemId) || !(isWorse || result === 'improved')) return resultLabels[result];
  if (catalogue[itemId].type === 'money') return isWorse ? 'Higher deductible' : 'Lower deductible';
  return isWorse ? 'Longer wait' : 'Shorter wait';
}

/** Everything that a client reads about one item, apart from the two reasons. An offer stores it. */
export interface ItemWords {
  label: string;
  explanation: string;
  result: string;
  today: string;
  offered: string;
  /** What accepting it means, where the two values do not say it. */
  accepting: string | null;
}

export function wordsOf(finding: Finding): ItemWords {
  const { itemId, result, current, quote } = finding;
  return {
    label: labelOf(itemId),
    explanation: explanations[itemId],
    result: resultLabel(itemId, result),
    today: currentText(itemId, current),
    offered: quoteText(itemId, quote),
    accepting: result === 'unclear' ? `Accepting means that ${acceptingUnclear(finding)}` : null,
  };
}

function acceptingUnclear({ itemId, quote }: Finding): string {
  const { type } = catalogue[itemId];
  if (quote.status === 'not_included' && !('termOf' in catalogue[itemId])) {
    return 'you go without this, although you may have it today.';
  }
  const taken =
    quote.status === 'stated' && type !== 'included'
      ? describe(itemId, quote)
      : 'the new policy as it is';
  return `you take ${taken} without knowing whether that is worse than what you have today.`;
}
