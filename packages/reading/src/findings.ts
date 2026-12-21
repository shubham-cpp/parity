import type { ExtractedItem, Findings, Reason, Source } from '@parity/contracts';
import { catalogue, describe } from '@parity/coverage';
import type { CoverageItem, ItemId, Value } from '@parity/coverage';

import { cap } from './wording.js';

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

const quoteOf = ({ page, start, end }: Source, pages: readonly string[]) =>
  pages[page - 1]?.slice(start, end) ?? null;

/** Words that can deny, limit or replace the value that stands beside them. */
const turning =
  /\b(?:added|amended|cancel(?:l?ed|s)|cannot|change[ds]|declined|delete[ds]?|endorsement|except\w*|exclu\w+|expire[ds]?|if|increased|instead|last|neither|never|no|none|nor|not|now|only|optional|previous\w*|prior|reduced|remove[ds]?|replace[ds]|subject|unless|until|void|without)\b|\w+n['’]t\b/i;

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

const listed = (...reasons: (Reason | false)[]) => reasons.filter((reason) => reason !== false);

/**
 * What was seen that speaks against a value. An item without a reason is written the same way in
 * the policy, which helps an agent to look and is no verdict.
 */
export function findingsOf(
  itemId: ItemId,
  item: ExtractedItem,
  pages: readonly string[],
): Findings {
  const { value, source, named, mentions } = item;
  const otherLine = mentions.some(({ mayChange }) => mayChange) && 'other_line';
  if (item.failure !== null || value.status === 'unknown') {
    return { reasons: listed('no_value', otherLine), turnedBy: null };
  }
  const quote = source && quoteOf(source, pages);
  const text = source && quote ? sentenceOf(source, pages) : '';
  const isAbsent = value.status === 'not_included';
  // That "not" is in the words for "Not covered" says nothing new.
  const turnedBy = isAbsent ? null : (turning.exec(text.replaceAll(cap, ''))?.[0] ?? null);
  return {
    reasons: listed(
      isAbsent && 'not_covered',
      !quote && 'no_words',
      !named && 'not_named',
      !isAbsent && Boolean(quote) && !standsIn(quote ?? '', itemId, value) && 'other_words',
      turnedBy !== null && 'turned',
      statesAnother(text, itemId, value) && 'other_amount',
      otherLine,
    ),
    turnedBy,
  };
}
