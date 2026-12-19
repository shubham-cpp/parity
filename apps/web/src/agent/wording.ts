import { catalogue, type CoverageItem, type ItemId, type Value } from '@parity/coverage';
import type { Origin, ReadingFlag } from '@parity/contracts';

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  trailingZeroDisplay: 'stripIfInteger',
});

/** Says that an item is not there. A deductible or waiting period is not something one is covered for. */
export const notIncludedLabel = (itemId: ItemId) =>
  'termOf' in catalogue[itemId] ? 'Does not apply' : 'Not covered';

export function describe(itemId: ItemId, value: Value): string {
  if (value.status === 'unknown') return 'Unknown';
  if (value.status === 'not_included') return notIncludedLabel(itemId);
  const item: CoverageItem = catalogue[itemId];
  switch (item.type) {
    case 'money':
      return dollars.format(Number(value.value) / 100);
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

export const flagText: Record<ReadingFlag, string> = {
  not_found:
    'Nothing was found about this. That does not mean it is not covered, so look for it in the policy.',
  no_source: 'The words given as the source are not in this policy.',
  wrong_page: 'The words given as the source are on another page than stated.',
  wrong_item: 'The words given as the source are about another item, or about more than one.',
  several_values: 'The words given as the source can be read in more than one way.',
  not_supported: 'The words given as the source do not state this value.',
  not_excluded: 'The words given as the source do not say that this is not covered.',
  conflict: 'Another line of this policy says something different.',
};

const because: Record<Extract<Origin, { kind: 'recorded' }>['because'], string> = {
  no_key: 'Live reading is not set up here.',
  workspace_limit: 'This demo has used all its live readings.',
  daily_limit: 'All live readings for today are used.',
  reader_failed: 'The live reading did not work this time.',
};

export function originText(origin: Origin): { title: string; text: string } {
  if (origin.kind === 'live') {
    return {
      title: 'Live AI reading',
      text: `Read just now by ${origin.model}. It can be wrong, so compare each value with its source.`,
    };
  }
  const source =
    origin.author === 'placeholder'
      ? 'These values were written by hand, with mistakes on purpose. No AI has read this policy.'
      : `These values were read earlier by ${origin.model ?? 'an AI model'} and stored.`;
  return { title: 'Recorded result', text: `${source} ${because[origin.because]}` };
}
