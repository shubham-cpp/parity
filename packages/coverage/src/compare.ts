import {
  catalogue,
  itemIds,
  type CoverageItem,
  type ItemId,
  type Policy,
  type Value,
} from './catalogue.js';
import { assess, materialities, type Business, type Materiality } from './materiality.js';

export const results = ['lost', 'reduced', 'unclear', 'gained', 'improved', 'same'] as const;
export type Result = (typeof results)[number];

export interface Finding {
  itemId: ItemId;
  result: Result;
  materiality: Materiality;
  /** Why this matters to the business, or why it does not apply. */
  reason: string;
  /** The values that were compared. */
  current: Value;
  quote: Value;
}

/** One finding per catalogue item, most serious first. The same input always gives the same list. */
export function compare(current: Policy, quote: Policy, business: Business): Finding[] {
  return itemIds
    .map((itemId) => ({
      ...assess(itemId, business),
      ...compareItem(itemId, current, quote),
      itemId,
    }))
    .sort(bySeriousness); // stable, so ties keep the catalogue order
}

type Comparison = Pick<Finding, 'result' | 'current' | 'quote'> &
  Partial<Pick<Finding, 'materiality' | 'reason'>>;

/** Compares one item, without judging how much it matters. */
export function compareItem(itemId: ItemId, current: Policy, quote: Policy): Comparison {
  const item: CoverageItem = catalogue[itemId];
  let before: Value = current[itemId];
  let after: Value = quote[itemId];

  const cover = item.termOf;
  if (cover) {
    if (isAbsent(current[cover]) || isAbsent(quote[cover])) {
      // Losing spoilage cover is one loss. Its deductible disappearing with it is not a second one.
      return {
        result: 'same',
        current: before,
        quote: after,
        materiality: 'low',
        reason: `This only applies when both policies include ${catalogue[cover].label.toLowerCase()}.`,
      };
    }
    // The cover may exist, so a missing deductible or waiting period is a gap in what we know.
    before = absentToUnknown(before);
    after = absentToUnknown(after);
  }
  return { result: resultOf(item, before, after), current: before, quote: after };
}

function resultOf(item: CoverageItem, before: Value, after: Value): Result {
  if (before.status === 'unknown' || after.status === 'unknown') return 'unclear';
  if (before.status === 'not_included') return after.status === 'stated' ? 'gained' : 'same';
  if (after.status === 'not_included') return 'lost';
  const change = rank(item, after.value) - rank(item, before.value);
  return change > 0 ? 'improved' : change < 0 ? 'reduced' : 'same';
}

/** Puts every value on one scale where higher is better for the client. */
function rank(item: CoverageItem, value: number | string | true): number {
  if (item.type === 'choice') return item.worstToBest.findIndex((choice) => choice.value === value);
  return item.type === 'money' && item.better === 'lower' ? -Number(value) : Number(value);
}

const isAbsent = (value: Value) => value.status === 'not_included';
const absentToUnknown = (value: Value): Value => (isAbsent(value) ? { status: 'unknown' } : value);

/** Anything that blocks binding comes first, then what matters most, then the worse result. */
function bySeriousness(a: Finding, b: Finding): number {
  return (
    group[a.result] - group[b.result] ||
    materialities.indexOf(a.materiality) - materialities.indexOf(b.materiality) ||
    results.indexOf(a.result) - results.indexOf(b.result)
  );
}

const group: Record<Result, number> = {
  lost: 0,
  reduced: 0,
  unclear: 0,
  gained: 1,
  improved: 1,
  same: 2,
};
