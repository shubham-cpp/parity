import { isLook, type Extracted, type ExtractedItem } from '@parity/contracts';
import type { ReadingFlag, Source } from '@parity/contracts';
import { catalogue, itemIds, type CoverageItem, type ItemId, type Value } from '@parity/coverage';
import type { Claim, Claims } from './claims.js';
import {
  cut,
  flatten,
  mentionsOf,
  overlaps,
  readDocument,
  type Doc,
  type Line,
} from './document.js';
import {
  anyExclusion,
  anyInclusion,
  exclusion,
  inclusion,
  neutral,
  onlyWords,
  pattern,
  plainHeading,
  wordings,
} from './wording.js';

/**
 * Compares each value that was read with the document. There are three outcomes:
 *
 * - failed: the quote is not on the page, is about another item, or does not hold the value. The
 *   value becomes `unknown`.
 * - look: the quote is real, but something is not simple. The value stays, with a flag, and the agent
 *   has to confirm it individually.
 * - checked (no flag): take the item's name and the value out of the line, and only neutral words are
 *   left. The lines around it are plain too, and no other line mentions the item.
 *
 * A list of bad words would always miss one. Here a word we did not think of only costs a look.
 */
export function checkSources(claims: Claims, pageTexts: readonly string[]): Extracted {
  const doc = readDocument(pageTexts);
  return Object.fromEntries(
    itemIds.map((itemId) => [itemId, checkItem(itemId, claims[itemId], doc)]),
  ) as unknown as Extracted;
}

function checkItem(itemId: ItemId, claim: Claim, doc: Doc): ExtractedItem {
  const { value } = claim;
  const mentions = mentionsOf(itemId, doc);
  /** The other lines that could be about the item. */
  const elsewhere = (source: Source | null) =>
    doc.lines
      .filter((line) => mentions.some((mention) => overlaps(line, mention)))
      .filter((line) => !source || !overlaps(line, source))
      .map(({ page, start, end }) => ({ page, start, end }));

  const result = (flag: ReadingFlag | null, source: Source | null): ExtractedItem => {
    const usable = flag === null || isLook(flag);
    return {
      value: usable && value ? value : { status: 'unknown' },
      flag,
      claimed: usable || value?.status === 'unknown' ? null : value,
      source,
      mentions: elsewhere(source),
    };
  };

  const places = findQuote(doc, flatten(claim.quote ?? '').trim());
  const onPage = places.filter(({ page }) => page === claim.page);
  const [first] = onPage;
  if (value?.status === 'unknown') return result('not_found', first ?? null);
  if (!first) return places[0] ? result('wrong_page', places[0]) : result('no_source', null);

  // The same words can be on a page twice: "Spoilage $50" inside "Spoilage $50,000", and by itself.
  const named = onPage.filter((place) => mentions.some((mention) => overlaps(mention, place)));
  const place = named.find((candidate) => value && holds(itemId, value, candidate, doc));
  if (!value || !place) return result(named[0] ? 'not_supported' : 'wrong_item', named[0] ?? first);
  const flag = notSimple(itemId, value, place, doc);
  return result(flag ?? (elsewhere(place).length > 0 ? 'mentioned_elsewhere' : null), place);
}

/** Whether the quote has the value in it, however it is worded. */
function holds(itemId: ItemId, value: Value, place: Source, { pages, lines }: Doc): boolean {
  const { type } = catalogue[itemId];
  if (value.status === 'stated' && typeof value.value === 'number') {
    // Only whole amounts count, so a quote that stops inside "$50,000" does not hold "$50".
    return lines
      .filter((line) => overlaps(line, place))
      .flatMap(({ amounts }) => amounts)
      .filter(({ start, end }) => start >= place.start && end <= place.end)
      .some((amount) => amount.unit === type && amount.value === value.value);
  }
  const quoted = textAt(pages, place);
  if (value.status === 'not_included') return anyExclusion.test(quoted);
  return (type === 'included' ? anyInclusion : valueWords(itemId, value)).test(quoted);
}

const textAt = (pages: string[], { page, start, end }: Source) =>
  (pages[page - 1] ?? '').slice(start, end);

/** The plain words for a value that is not a number. */
function valueWords(itemId: ItemId, value: Value): RegExp {
  if (value.status === 'not_included') return exclusion;
  const item: CoverageItem = catalogue[itemId];
  if (item.type !== 'choice' || value.status !== 'stated') return inclusion;
  const choice = item.worstToBest.find((option) => option.value === value.value);
  return pattern(choice?.label ?? '');
}

/** Why a person has to look at the line. Undefined when everything in and around it is plain. */
function notSimple(itemId: ItemId, value: Value, place: Source, doc: Doc): ReadingFlag | undefined {
  const lines = doc.lines.filter((line) => overlaps(line, place));
  const [first, ...more] = lines;
  if (!first) return 'other_words';
  const { start } = first;
  let rest = textAt(doc.pages, { ...first, end: more.at(-1)?.end ?? first.end });

  // Only one value is taken out. A second one stays, and a number is never neutral.
  const [amount] = lines.flatMap(({ amounts }) => amounts);
  if (value.status === 'stated' && typeof value.value === 'number') {
    if (amount) rest = cut(rest, amount.start - start, amount.end - start);
  } else {
    rest = rest.replace(valueWords(itemId, value), ' ');
  }
  const name = pattern(wordings[itemId].name);
  if (!name.test(rest)) return 'unclear_name';
  const own = wordings[itemId].neutral?.split(' ') ?? [];
  if (!onlyWords(rest.replace(name, ' '), new Set([...neutral, ...own]))) return 'other_words';
  // "Deductible: none" is a deductible of $0 and not a cover that is left out.
  if (value.status === 'not_included' && 'termOf' in catalogue[itemId]) return 'other_words';
  return isPlainLayout(lines, doc.body) ? undefined : 'unclear_layout';
}

/**
 * A value belongs to the name beside it, or above it, only when the lines around agree.
 *
 * Above: going up over rows of the same shape must end at a plain heading. That rules out tables that
 * were read column by column, values printed above their names, and headings such as "Last year".
 * Below: there must be another item or a plain heading, and not "Not purchased" or a second value.
 */
function isPlainLayout(own: Line[], body: Line[]): boolean {
  const [first, second, ...more] = own;
  if (!first || more.length > 0) return false;
  // A small letter means that the line goes on with the sentence before it.
  if (/^[a-z]/.test(first.text) || (second && !isPair(first, second))) return false;

  let above = body.indexOf(first) - 1;
  if (second) while (isPair(body[above - 1], body[above])) above -= 2;
  else while (isRow(body[above])) above--;
  const heading = body[above];
  if (heading && !isPlainHeading(heading)) return false;

  const below = body[body.indexOf(second ?? first) + 1];
  if (below?.page !== first.page) return true;
  return below.startsWithName || isPlainHeading(below);
}

const isRow = (line?: Line) => line?.startsWithName && line.hasValue;
const isPair = (name?: Line, value?: Line) =>
  name?.startsWithName && !name.hasValue && value?.hasValue && !value.named;
// "Part 2. Property" is plain. A longer number could be an amount or a date.
const isPlainHeading = ({ text }: Line) => onlyWords(text.replace(/\b\d\b/g, ''), plainHeading);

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
