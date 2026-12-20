import {
  catalogue,
  currentText,
  describe,
  isLowerBetter,
  quoteText,
  type CoverageItem,
  type ItemId,
  type Materiality,
  type Value,
} from '@parity/coverage';
import type { Failure, Origin } from '@parity/contracts';
import { isConflict, isUnanswered, messageOf } from '../api';

export { currentText, describe, quoteText };
export { notIncludedLabel, resultLabel, resultLabels } from '@parity/coverage';
export * from '../wording';

/** Why there is no value to accept, and what to look for. */
export const failureText: Record<Failure, string> = {
  not_found:
    'The AI found nothing about this. That does not mean it is not covered. Look for it in the policy, also under another name.',
  no_source:
    'The words the AI gave as its source are not in this policy. Look for the value yourself.',
  wrong_page:
    'The AI gave the wrong page for these words, so the value was refused. Read the marked line and enter what it says.',
  wrong_item:
    'The marked line names another coverage and not this one, so the value was refused. Look for the line about this one.',
  not_supported:
    'The marked line is about this item, but the value the AI read is not in it. Read the line and enter what it says.',
};

/** What both groups of values have in common. Each sentence has to be true for every item in it. */
export const groupText = {
  closer: {
    title: 'Look closer',
    text: 'The policy says these in other words, says more about them, or leaves something unclear.',
  },
  same: {
    title: 'Written the same way',
    text: 'The policy’s words hold the same value. That does not make it right, so compare each one.',
  },
} as const;

const because: Record<Extract<Origin, { kind: 'recorded' }>['because'], string> = {
  no_key: 'Live reading is not set up here.',
  workspace_limit: 'This demo has used all its live readings.',
  daily_limit: 'All live readings for today are used.',
  reader_failed: 'The live reading did not work this time.',
  prepared: 'The prepared example never reads live.',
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

/** What an endorsement brings back, beside what the client has today. */
export function restoreText(itemId: ItemId, matchesCurrent: boolean): string {
  const isWait = catalogue[itemId].type === 'hours';
  if (!isLowerBetter(itemId)) {
    return matchesCurrent
      ? 'At least as much as today.'
      : 'Still less than today, so it would stay open.';
  }
  const worse = isWait ? 'longer' : 'higher';
  return matchesCurrent
    ? `No ${worse} than today.`
    : `Still ${worse} than today, so it would stay open.`;
}

/**
 * Whether the coverage that this item is a condition of is there. A deductible or a waiting period then
 * has a value, even if nobody knows it, so "Does not apply" would be wrong.
 */
export function hasCoverage(itemId: ItemId, valueOf: (itemId: ItemId) => Value): boolean {
  const item: CoverageItem = catalogue[itemId];
  return item.termOf?.some((cover) => valueOf(cover).status === 'stated') ?? false;
}

/** Both values in one sentence. */
export function changeText(itemId: ItemId, current: Value, quote: Value): string {
  const today = current.status === 'unknown' ? 'Not stated' : describe(itemId, current);
  const inQuote = quoteText(itemId, quote);
  return `${today} today, ${quote.status === 'stated' ? inQuote : inQuote.toLowerCase()} in this quote`;
}

export const materialityText: Record<Materiality, string> = {
  high: 'Matters a lot for this business',
  medium: 'Matters for this business',
  low: 'Matters little for this business',
};

/** What to say after a change failed and the page has loaded again what is stored. */
export function afterReload(error: Error): string {
  if (isConflict(error)) {
    return 'Not saved, because something about this client was changed meanwhile, for example in another window. The page now shows the newest state. Check it and decide again.';
  }
  if (isUnanswered(error)) {
    return 'The connection was lost, so the change may not have been saved. The page now shows what is stored.';
  }
  return messageOf(error);
}
