import {
  catalogue,
  itemIds,
  type CoverageItem,
  type ItemId,
  type Policy,
  type Value,
} from './catalogue.js';
import { labelOf } from './wording.js';
import { assess, materialities, type Business, type Materiality } from './materiality.js';

/** Every result, and whether it stops the policy from being bound until someone deals with it. */
const blocking = {
  lost: true,
  reduced: true,
  unclear: true,
  gained: false,
  improved: false,
  same: false,
  not_applicable: false,
} as const;

export type Result = keyof typeof blocking;
/** Worst first. */
export const results = Object.keys(blocking) as Result[];

/** Only a result listed as harmless passes. Anything unrecognised blocks. */
export const blocksBinding = (result: Result): boolean =>
  (blocking as Partial<Record<string, boolean>>)[result] !== false;

export interface Finding {
  itemId: ItemId;
  result: Result;
  materiality: Materiality;
  /** Why this matters to the business, or why it does not apply. */
  reason: string;
  /** The values that were compared. One that could not be read is `unknown`. */
  current: Value;
  quote: Value;
}

/** One finding per catalogue item, most serious first. The same input always gives the same list. */
export function compare(current: Policy, quote: Policy, business: Business): Finding[] {
  return itemIds
    .map((itemId) => {
      const comparison = compareItem(itemId, current, quote);
      const verdict =
        comparison.result === 'not_applicable' ? notApplicable(itemId) : assess(itemId, business);
      return { itemId, ...comparison, ...verdict };
    })
    .sort(bySeriousness); // stable, so ties keep the catalogue order
}

/** Compares one item. How much it matters to the business is decided in `compare`. */
export function compareItem(
  itemId: ItemId,
  current: Policy,
  quote: Policy,
): Pick<Finding, 'result' | 'current' | 'quote'> {
  const item: CoverageItem = catalogue[itemId];
  let before = rank(item, current[itemId]);
  let after = rank(item, quote[itemId]);

  const covers = item.termOf;
  let applies = true;
  if (covers) {
    // A side "has none" only when every cover is known to be absent.
    const hasNone = (policy: Policy) =>
      covers.every((cover) => rank(catalogue[cover], policy[cover]) === 'absent');
    applies = !hasNone(current) && !hasNone(quote);
    // Where a cover may exist, a missing deductible is a gap in what we know, not a lost deductible.
    if (before === 'absent') before = 'unknown';
    if (after === 'absent') after = 'unknown';
  }
  return {
    result: applies ? resultOf(before, after) : 'not_applicable',
    current: before === 'unknown' ? { status: 'unknown' } : current[itemId],
    quote: after === 'unknown' ? { status: 'unknown' } : quote[itemId],
  };
}

/** A number where higher is better for the client, whatever the item is measured in. */
type Rank = number | 'absent' | 'unknown';

function rank(item: CoverageItem, value: Value | undefined): Rank {
  if (value?.status === 'not_included') return 'absent';
  // Data may come from a file or a database, so anything that cannot be read is unknown.
  if (value?.status !== 'stated') return 'unknown';
  const stated: unknown = value.value;
  switch (item.type) {
    case 'included':
      return stated === true ? 1 : 'unknown';
    case 'choice': {
      const index = item.worstToBest.findIndex((choice) => choice.value === stated);
      return index === -1 ? 'unknown' : index;
    }
    default:
      if (!Number.isSafeInteger(stated) || Number(stated) < 0) return 'unknown';
      return item.better === 'lower' ? -Number(stated) : Number(stated);
  }
}

function resultOf(before: Rank, after: Rank): Result {
  if (before === 'unknown' || after === 'unknown') return 'unclear';
  if (before === after) return 'same';
  if (before === 'absent') return 'gained';
  if (after === 'absent') return 'lost';
  return after > before ? 'improved' : after < before ? 'reduced' : 'same';
}

function notApplicable(itemId: ItemId): Pick<Finding, 'materiality' | 'reason'> {
  const item: CoverageItem = catalogue[itemId];
  const covers = (item.termOf ?? []).map((cover) => labelOf(cover).toLowerCase());
  const list = covers.length > 1 ? `at least one of: ${covers.join(', ')}` : covers.join();
  return {
    materiality: 'low',
    reason: `This only applies when both policies include ${list}.`,
  };
}

/** What blocks binding comes first, then what matters most, then the worse result. */
function bySeriousness(a: Finding, b: Finding): number {
  const order = ({ result, materiality }: Finding) => [
    blocksBinding(result) ? 0 : result === 'gained' || result === 'improved' ? 1 : 2,
    materialities.indexOf(materiality),
    results.indexOf(result),
  ];
  const right = order(b);
  return order(a).reduce((sooner, place, index) => sooner || place - (right[index] ?? 0), 0);
}
