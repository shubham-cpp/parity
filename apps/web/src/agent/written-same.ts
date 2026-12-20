import type { ExtractedItem, PolicyItems, ReadPolicy } from '@parity/contracts';
import { catalogue, itemIds, type CoverageItem, type ItemId, type Value } from '@parity/coverage';
import { describe } from './wording';

/** A whole number with its unit. “$1,000,000”, “$1.5M” and “$1,000 million” do not hold “$1,000”. */
const dollars =
  /\$\s*(\d[\d,]*)(?:\.0+)?(?![\d,]*\d|\.\d|\s*(?:[kmb]|bn|thousand|million|billion)\b)/gi;
const months = /(?<![\d.,])(\d[\d,]*)\s+months?\b/gi;
const hours = /(?<![\d.,])(\d[\d,]*)\s+hours?\b/gi;

/** With one of these the same words can say the opposite. */
const turnsAround = / (?:not|no|never|except|unless|excluded|excluding) /;

const holds = (text: string, pattern: RegExp, amount: number) =>
  Array.from(text.matchAll(pattern)).some(
    ([, digits = '']) => Number(digits.replaceAll(',', '')) === amount,
  );

/** Whether the policy's words hold the value as Parity shows it, without anything converted. */
export function standsIn(text: string, itemId: ItemId, value: Value): boolean {
  if (value.status !== 'stated') return false;
  const item: CoverageItem = catalogue[itemId];
  const amount = Number(value.value);
  switch (item.type) {
    case 'money':
      return holds(text, dollars, amount / 100);
    case 'months':
      return holds(text, months, amount);
    case 'hours':
      return holds(text, hours, amount);
    default: {
      const words = (from: string) =>
        ` ${
          from
            .toLowerCase()
            .match(/[a-z]+/g)
            ?.join(' ') ?? ''
        } `;
      const said = words(text);
      return said.includes(words(describe(itemId, value))) && !turnsAround.test(said);
    }
  }
}

export const quoteOf = ({ source }: Pick<ExtractedItem, 'source'>, pages: readonly string[]) =>
  source && (pages[source.page - 1]?.slice(source.start, source.end) ?? null);

/** Nothing was converted, and nothing was seen that speaks against the value. It can still be wrong. */
function isWrittenTheSame(itemId: ItemId, item: ExtractedItem, pages: readonly string[]): boolean {
  const quote = quoteOf(item, pages);
  return (
    quote !== null &&
    item.failure === null &&
    item.named &&
    item.extra.length === 0 &&
    !item.mentions.some(({ mayChange }) => mayChange) &&
    standsIn(quote, itemId, item.value)
  );
}

export interface Groups {
  closer: ItemId[];
  same: ItemId[];
}

/** Depends only on what was read, so an item stays in its place when it is confirmed. */
export function groupsOf({ items, pages }: Pick<ReadPolicy, 'pages'> & { items: PolicyItems }) {
  const groups: Groups = { closer: [], same: [] };
  for (const itemId of itemIds) {
    groups[isWrittenTheSame(itemId, items[itemId], pages) ? 'same' : 'closer'].push(itemId);
  }
  return groups;
}

/** The items in the order they are shown, which is also the order in which the page goes on. */
export function shownOrder(policy: ReadPolicy): ItemId[] {
  const { closer, same } = groupsOf(policy);
  return [...closer, ...same];
}
