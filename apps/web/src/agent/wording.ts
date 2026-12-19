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

/** Why an item needs a decision of its own, and what to look for. */
export const flagText: Record<ReadingFlag, string> = {
  other_words:
    'The marked line says more than the name and one value. Read the whole line: does it set a condition, belong to something else, or take the cover away?',
  unclear_name:
    'The marked line does not name this item in full. Check which cover it belongs to, for example under which heading it stands.',
  unclear_layout:
    'The lines around the marked one leave open what the value belongs to. Check that it is not the value of the line above or below.',
  mentioned_elsewhere:
    'Other lines in this policy mention this too. Check that none of them changes the value.',
  not_found:
    'The AI found nothing about this. That does not mean it is not covered. Look for it in the policy, also under another name.',
  no_source:
    'The words the AI gave as its source are not in this policy. Look for the value yourself.',
  wrong_page:
    'The AI gave the wrong page for these words, so the value was refused. Read the marked line and enter what it says.',
  wrong_item:
    'The marked line does not name this item, so the value was refused. It may belong to another cover. Look for the line about this one.',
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
