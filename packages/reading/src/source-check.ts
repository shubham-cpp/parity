import type { Extracted, ExtractedItem, Failure, Source } from '@parity/contracts';
import { catalogue, itemIds } from '@parity/coverage';
import type { CoverageItem, ItemId, Value } from '@parity/coverage';

import { findAmounts } from './amounts.js';
import type { Claim, Claims } from './claims.js';
import { cut, flatten, mentionsOf, overlaps, readDocument } from './document.js';
import type { Doc } from './document.js';
import { otherLines } from './other-lines.js';
import {
  condition,
  exclusion,
  filler,
  inclusion,
  otherCover,
  pattern,
  wordings,
} from './wording.js';

/**
 * Compares each value that was read with the document, and refuses it when its quote is false: not
 * on the page, only about another item, or without the value.
 *
 * It does not say that any value is right. A quote can be real and still be last year's limit, a
 * premium, or a cover that a later page removes. A person has to read each value in its place. The
 * notes (`extra`, `named` and `mentions`) help with that, and no notes does not mean no problem.
 */
export function checkSources(claims: Claims, pageTexts: readonly string[]): Extracted {
  const doc = readDocument(pageTexts);
  // SAFETY: there is one entry for every catalogue item, and `checkItem` keeps the type of each value.
  return Object.fromEntries(
    itemIds.map((itemId) => [itemId, checkItem(itemId, claims[itemId], doc)]),
  ) as Extracted;
}

function checkItem(itemId: ItemId, { value, page, quote }: Claim, doc: Doc): ExtractedItem {
  const own = mentionsOf(itemId, doc);
  const refused = (failure: Failure, source: Source | null): ExtractedItem => ({
    value: { status: 'unknown' },
    failure,
    claimed: value?.status === 'unknown' ? null : value,
    source,
    extra: [],
    named: true,
    mentions: otherLines(itemId, { status: 'unknown' }, doc, source),
  });

  const places = findQuote(doc, flatten(quote ?? '').trim());
  const onPage = places.filter((place) => place.page === page);
  const [first] = onPage;
  if (value?.status === 'unknown') return refused('not_found', first ?? null);
  if (!first) return places[0] ? refused('wrong_page', places[0]) : refused('no_source', null);

  // The same words can be on a page twice: "Spoilage $50" inside "Spoilage $50,000", and by itself.
  const possible = onPage.filter((place) => !namesOnlyAnother(place, own, doc));
  for (const source of possible) {
    const held = value && findValue(itemId, value, source, doc);
    if (!held) continue;
    const line = wholeLines(source, doc);
    return {
      value,
      failure: null,
      claimed: null,
      source,
      extra: extraWords(itemId, line, held, doc),
      named: own.some((mention) => overlaps(mention, line)),
      mentions: otherLines(itemId, value, doc, source),
    };
  }
  return refused(possible[0] ? 'not_supported' : 'wrong_item', possible[0] ?? first);
}

const textAt = ({ pages }: Doc, { page, start, end }: Source) =>
  (pages[page - 1] ?? '').slice(start, end);

/** The lines that the quote touches, from the start of the first to the end of the last. */
function wholeLines(place: Source, { lines }: Doc): Source {
  const touched = lines.filter((line) => overlaps(line, place));
  return {
    page: place.page,
    start: touched[0]?.start ?? place.start,
    end: touched.at(-1)?.end ?? place.end,
  };
}

/** The quote decides. If it names nothing, such as "$25,000", the rest of its line does. */
function namesOnlyAnother(quote: Source, own: Source[], doc: Doc): boolean {
  for (const part of [quote, wholeLines(quote, doc)]) {
    if (own.some((mention) => overlaps(mention, part))) return false;
    const names = doc.lines.flatMap((line) =>
      line.names.filter(
        ({ itemId, ...at }) => itemId && overlaps({ page: line.page, ...at }, part),
      ),
    );
    if (names.length > 0 || otherCover.test(textAt(doc, part))) return true;
  }
  return false;
}

/** Where in the quote the value is, however it is worded. */
function findValue(itemId: ItemId, value: Value, quote: Source, doc: Doc): Source | undefined {
  const { page } = quote;
  if (value.status === 'stated' && typeof value.value === 'number') {
    // Amounts come from the whole page, so a quote that stops inside "$50,000" does not hold "$50".
    const amount = findAmounts(doc.pages[page - 1] ?? '').find(
      ({ unit, value: found, start, end }) =>
        unit === catalogue[itemId].type &&
        found === value.value &&
        start >= quote.start &&
        end <= quote.end,
    );
    return amount && { page, start: amount.start, end: amount.end };
  }
  const match = valueWords(itemId, value).exec(textAt(doc, quote));
  if (!match) return undefined;
  const start = quote.start + match.index;
  return { page, start, end: start + match[0].length };
}

/** The words for a value that is not a number. */
function valueWords(itemId: ItemId, value: Value): RegExp {
  if (value.status === 'not_included') return exclusion;
  const item: CoverageItem = catalogue[itemId];
  if (item.type !== 'choice' || value.status !== 'stated') return inclusion;
  const choice = item.worstToBest.find((option) => option.value === value.value);
  return pattern(choice?.label ?? '');
}

/**
 * What the line says apart from the item's name and the value, such as a form number or premium.
 * Half a sentence helps nobody, so of a sentence only other amounts and conditions are given.
 */
function extraWords(itemId: ItemId, line: Source, value: Source, doc: Doc): string[] {
  const { name, any } = wordings[itemId];
  const text = cut(textAt(doc, line), value.start - line.start, value.end - line.start);
  const fullName = pattern(name);
  const ownWords = fullName.test(text) ? fullName : new RegExp(`(?<!\\w)(?:${any})\\w*`, 'i');
  const parts = text
    .replace(ownWords, (found) => ' '.repeat(found.length))
    .split(/\s{2,}/)
    .map((part) => part.replaceAll(/^[\s.,:;)-]+|[\s.,:;(-]+$/g, ''))
    .filter((part) => part && !filler.test(part));
  if (!text.trimEnd().endsWith('.')) return parts;
  return parts.flatMap((part) => (condition.test(part) ? part : amountsIn(part)));
}

const amountsIn = (text: string) => [
  ...findAmounts(text).map(({ start, end }) => text.slice(start, end)),
  ...(text.match(/\d+(?:\.\d+)? ?%/g) ?? []),
];

/** Every place where the quote stands as whole words. */
function findQuote({ pages }: Doc, quote: string): Source[] {
  if (!quote) return [];
  return pages.flatMap((text, index) => {
    const found: Source[] = [];
    for (let at = text.indexOf(quote); at !== -1; at = text.indexOf(quote, at + 1)) {
      const end = at + quote.length;
      if (!insideWord(text, at) && !insideWord(text, end)) {
        found.push({ page: index + 1, start: at, end });
      }
    }
    return found;
  });
}

const insideWord = (text: string, at: number) =>
  /^[\p{L}\p{N}]{2}$/u.test(text.slice(at - 1, at + 1));
