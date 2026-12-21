import type { ExtractedItem, Findings } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import type { ItemId } from '@parity/coverage';

/*
 * How the page shows the items that were read. What speaks against a value comes from the server,
 * as `findings`.
 */

export const quoteOf = ({ source }: Pick<ExtractedItem, 'source'>, pages: readonly string[]) =>
  source && (pages[source.page - 1]?.slice(source.start, source.end) ?? null);

const connects = /^(?:an?|and|are|as|at|by|from|in|is|of|or|the|to|up|with)\b/i;

const size = (part: string) => part.split(' ').length;

/**
 * What else is on the line, without the halves of sentences that are left when the name and the
 * value are taken out: a form number, an amount, or a short phrase.
 */
export function alsoOnLine(extra: readonly string[]): string[] {
  const isProse = extra.some((part) => connects.test(part) || size(part) > 8);
  return extra.flatMap((part) => {
    const form = /\b[A-Z]{2,4} \d[\d ]*\d\b/.exec(part)?.[0];
    if (form) return form;
    const isShort = size(part) <= 8 && !connects.test(part);
    if (/[$%]/.test(part)) {
      return isShort ? part : (part.match(/\$ ?\d[\d,.]*(?:\d| million)|\d[\d.]* ?%/g) ?? []);
    }
    const isPhrase = size(part) > 1 || !/^[a-z]/.test(part);
    return isShort && isPhrase && !isProse ? part : [];
  });
}

/** What the groups read of each item. */
type Found = Record<ItemId, { findings: Findings }>;

export interface Groups {
  /** Items with a reason to look closer. */
  closer: ItemId[];
  /** Items written the same way in the policy. */
  same: ItemId[];
}

/** Depends only on what was read, so an item stays in its place when it is confirmed. */
export function groupsOf({ items }: { items: Found }): Groups {
  const groups: Groups = { closer: [], same: [] };
  for (const itemId of itemIds) {
    groups[items[itemId].findings.reasons.length === 0 ? 'same' : 'closer'].push(itemId);
  }
  return groups;
}

/** The items in the order they are shown, which is also the order in which the page goes on. */
export function shownOrder(policy: { items: Found }): ItemId[] {
  const { closer, same } = groupsOf(policy);
  return [...closer, ...same];
}
