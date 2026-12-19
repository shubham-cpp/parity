import { catalogue, type CoverageItem, type ItemId, type Value } from '@parity/coverage';
import type { Failure, Origin } from '@parity/contracts';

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

/** Why there is no value to accept, and what to look for. */
export const failureText: Record<Failure, string> = {
  not_found:
    'The AI found nothing about this. That does not mean it is not covered. Look for it in the policy, also under another name.',
  no_source:
    'The words the AI gave as its source are not in this policy. Look for the value yourself.',
  wrong_page:
    'The AI gave the wrong page for these words, so the value was refused. Read the marked line and enter what it says.',
  wrong_item:
    'The marked line names another cover and not this one, so the value was refused. Look for the line about this one.',
  not_supported:
    'The marked line is about this item, but the value the AI read is not in it. Read the line and enter what it says.',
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
      text: `Read by ${origin.model} during this demo. It can be wrong, so compare each value with its source.`,
    };
  }
  return {
    title: 'Recorded result',
    text: `These values were read earlier by ${origin.model} and stored. ${because[origin.because]}`,
  };
}
