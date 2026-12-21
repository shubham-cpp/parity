import type { ExtractedItem, PolicyItems, ReadPolicy, Source } from '@parity/contracts';
import { catalogue, itemIds } from '@parity/coverage';
import type { CoverageItem, ItemId, Value } from '@parity/coverage';

import { describe } from './wording';

/** A whole number with its unit. “$1,000,000”, “$1.5M” and “$1,000 million” do not hold “$1,000”. */
const dollars =
  /\$\s*(\d[\d,]*)(?:\.0+)?(?![\d,]*\d|\.\d|\s*(?:[kmb]|bn|thousand|million|billion)\b)/gi;
const months = /(?<![\d.,])(\d[\d,]*)\s+months?\b/gi;
const hours = /(?<![\d.,])(\d[\d,]*)\s+hours?\b/gi;

const holds = (text: string, pattern: RegExp, amount: number) =>
  Array.from(text.matchAll(pattern)).some(
    ([, digits = '']) => Number(digits.replaceAll(',', '')) === amount,
  );

/** The words alone, in small letters, with a space on each side. */
const words = (from: string) =>
  ` ${
    from
      .toLowerCase()
      .match(/[a-z]+/g)
      ?.join(' ') ?? ''
  } `;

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
    case 'choice':
    case 'included':
      return words(text).includes(words(describe(itemId, value)));
  }
}

export const quoteOf = ({ source }: Pick<ExtractedItem, 'source'>, pages: readonly string[]) =>
  source && (pages[source.page - 1]?.slice(source.start, source.end) ?? null);

/** Words that can deny, limit or replace the value that stands beside them. */
const turning =
  /\b(?:added|amended|cancel(?:l?ed|s)|cannot|change[ds]|declined|delete[ds]?|endorsement|except\w*|exclu\w+|expire[ds]?|if|increased|instead|last|neither|never|no|none|nor|not|now|only|optional|previous\w*|prior|reduced|remove[ds]?|replace[ds]|subject|unless|until|void|without)\b|\w+n['’]t\b/i;
/** These say how far a limit goes, and deny nothing. */
const cap = /\bno (?:earlier|later|less|longer|more) than\b|\band no more\b/gi;

/** The lines of the source, with the lines above and below that belong to the same sentence. */
function sentenceOf({ page, start, end }: Source, pages: readonly string[]): string {
  const text = pages[page - 1] ?? '';
  const above = text.slice(0, start).split('\n');
  let from = above.length - 1;
  while (from > 0 && /^[a-z]/.test((above[from] ?? '') + text.slice(start))) from--;
  const [below = ''] = /^[^\n]*(?:\n(?=[a-z])[^\n]*)*/.exec(text.slice(end)) ?? [];
  return above.slice(from).join('\n') + text.slice(start, end) + below;
}

function amountsOf(type: CoverageItem['type']): RegExp {
  if (type === 'money') return /\$\s*(\d[\d,]*)/g;
  return type === 'months' ? months : hours;
}

/**
 * Whether a line that states the value also states another one for the item. What stands behind a
 * limit in a table is its deductible or premium: a smaller amount, with nothing said about it.
 */
function statesAnother(text: string, itemId: ItemId, value: Value): boolean {
  if (value.status !== 'stated' || typeof value.value !== 'number') return false;
  const { type } = catalogue[itemId];
  const pattern = amountsOf(type);
  const stated = value.value / (type === 'money' ? 100 : 1);
  const found = Array.from(text.matchAll(pattern), ({ 0: { length }, 1: digits = '', index }) => ({
    amount: Number(digits.replaceAll(',', '')),
    end: index + length,
  }));
  const at = found.findIndex(({ amount }) => amount === stated);
  return (
    (type === 'money' && /\d\s*(?:%|percent)/i.test(text)) ||
    found.some(
      ({ amount, end }, index) =>
        amount !== stated &&
        (index < at || amount > stated || /[a-z]/i.test(text.slice(end).replace(/included/i, ''))),
    )
  );
}

export type Reason =
  | 'no_value'
  | 'not_covered'
  | 'no_words'
  | 'not_named'
  | 'other_words'
  | 'turned'
  | 'other_amount'
  | 'other_line';

export interface Findings {
  /** Why an item needs a closer look. Without one, it can still be wrong. */
  reasons: Reason[];
  /** The word in its line that can turn the value around. */
  turnedBy: string | undefined;
}

const listed = (...reasons: (Reason | false)[]) => reasons.filter((reason) => reason !== false);

/** What was seen that speaks against a value. It depends only on what was read. */
export function findingsOf(
  itemId: ItemId,
  item: ExtractedItem,
  pages: readonly string[],
): Findings {
  const { value, source, named, mentions } = item;
  const otherLine = mentions.some(({ mayChange }) => mayChange) && 'other_line';
  if (item.failure !== null || value.status === 'unknown') {
    return { reasons: listed('no_value', otherLine), turnedBy: undefined };
  }
  const quote = quoteOf(item, pages);
  const text = source && quote ? sentenceOf(source, pages) : '';
  const isAbsent = value.status === 'not_included';
  // That "not" is in the words for "Not covered" says nothing new.
  const turnedBy = isAbsent ? undefined : turning.exec(text.replaceAll(cap, ''))?.[0];
  return {
    reasons: listed(
      isAbsent && 'not_covered',
      !quote && 'no_words',
      !named && 'not_named',
      !isAbsent && Boolean(quote) && !standsIn(quote ?? '', itemId, value) && 'other_words',
      turnedBy !== undefined && 'turned',
      statesAnother(text, itemId, value) && 'other_amount',
      otherLine,
    ),
    turnedBy,
  };
}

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

export interface Groups {
  closer: ItemId[];
  same: ItemId[];
}

/** Depends only on what was read, so an item stays in its place when it is confirmed. */
export function groupsOf({ items, pages }: Pick<ReadPolicy, 'pages'> & { items: PolicyItems }) {
  const groups: Groups = { closer: [], same: [] };
  for (const itemId of itemIds) {
    const { reasons } = findingsOf(itemId, items[itemId], pages);
    groups[reasons.length === 0 ? 'same' : 'closer'].push(itemId);
  }
  return groups;
}

/** The items in the order they are shown, which is also the order in which the page goes on. */
export function shownOrder(policy: ReadPolicy): ItemId[] {
  const { closer, same } = groupsOf(policy);
  return [...closer, ...same];
}
