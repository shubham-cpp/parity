import type { Extracted, ExtractedItem, ReadingFlag, Source } from '@parity/contracts';
import { catalogue, itemIds, type CoverageItem, type ItemId, type Value } from '@parity/coverage';
import { findAmounts, type Amount } from './amounts.js';
import type { Claim, Claims } from './claims.js';
import { exclusion, findMentions, inclusion, type Mention } from './wording.js';

/**
 * Decides whether a value that was read may be trusted. A true quote is not enough, so three things
 * must hold: the quote is on the stated page, it names this item and no other, and it holds exactly
 * this value. Then no other line of the document may say something else about the item.
 *
 * Amounts and names are found in the page and only then matched to the quote. A quote that stops in
 * the middle of "$50,000" or leaves out the "not" before "covered" is therefore caught.
 */
export function checkSources(claims: Claims, pageTexts: readonly string[]): Extracted {
  const pages = pageTexts.map(indexPage);
  return Object.fromEntries(
    itemIds.map((itemId) => [itemId, checkItem(itemId, claims[itemId], pages)]),
  ) as unknown as Extracted;
}

interface Page {
  text: string;
  mentions: Mention[];
  amounts: Amount[];
  lines: Span[];
}
interface Span {
  start: number;
  end: number;
}

function checkItem(itemId: ItemId, claim: Claim, pages: Page[]): ExtractedItem {
  const refuse = (flag: ReadingFlag, source: Source | null = null): ExtractedItem => ({
    value: { status: 'unknown' },
    flag,
    claimed: claim.value?.status === 'unknown' ? null : claim.value,
    source,
  });

  const quote = flatten(claim.quote ?? '').trim();
  const page = claim.page === null ? undefined : pages[claim.page - 1];
  const spans = page && quote ? findQuote(page, quote) : [];
  const [first] = spans;

  if (claim.value?.status === 'unknown') {
    return refuse('not_found', first && claim.page ? { page: claim.page, ...first } : null);
  }
  if (!quote) return refuse('no_source');
  if (!page || !first || claim.page === null) {
    const elsewhere = findAnywhere(pages, quote);
    return elsewhere ? refuse('wrong_page', elsewhere) : refuse('no_source');
  }

  // The same words can be on a page twice. One place that proves the value is enough.
  let flag: ReadingFlag | undefined;
  for (const span of spans) {
    const problem = problemWith(itemId, claim.value, page, span);
    const source = { page: claim.page, ...span };
    if (!problem && claim.value) {
      return contradicted(itemId, claim.value, pages)
        ? refuse('conflict', source)
        : { value: claim.value, flag: null, claimed: null, source };
    }
    flag ??= problem;
  }
  return refuse(flag ?? 'not_supported', { page: claim.page, ...first });
}

/** `undefined` when the passage proves the value. A value that could not be read is null. */
function problemWith(
  itemId: ItemId,
  value: Value | null,
  page: Page,
  span: Span,
): ReadingFlag | undefined {
  if (!namesOnly(itemId, page, span)) return 'wrong_item';

  const values = valuesIn(itemId, page, span);
  const passage = page.text.slice(span.start, span.end);
  const excluded = exclusion.test(passage);
  // The quote may have left out a "not covered" that stands on the same line.
  const line = lineAround(page, span);
  if (!excluded && exclusion.test(page.text.slice(line.start, line.end))) return 'several_values';

  if (value?.status === 'not_included') {
    if (!excluded) return 'not_excluded';
    return values.length > 0 ? 'several_values' : undefined;
  }
  if (excluded || values.length > 1) return 'several_values';
  return value?.status === 'stated' && values[0] === value.value ? undefined : 'not_supported';
}

/** Whether a line that is only about this item says something else, as a changed limit would. */
function contradicted(itemId: ItemId, value: Value, pages: Page[]): boolean {
  return pages.some((page) =>
    page.lines.some((line, index) => {
      if (!namesOnly(itemId, page, line)) return false;
      const next = page.lines[index + 1];
      const says = (span: Span) => ({
        excluded: exclusion.test(page.text.slice(span.start, span.end)),
        values: valuesIn(itemId, page, span),
      });
      let { excluded, values } = says(line);
      // Some layouts print the value on the line below the name.
      if (!excluded && values.length === 0 && next && !namesAnything(page, next)) {
        ({ excluded, values } = says({ start: line.start, end: next.end }));
      }
      if (value.status !== 'stated') return values.length > 0;
      return excluded || values.some((other) => other !== value.value);
    }),
  );
}

const mentionsIn = (page: Page, span: Span) =>
  page.mentions.filter((mention) => mention.start < span.end && mention.end > span.start);

const namesAnything = (page: Page, span: Span) => mentionsIn(page, span).length > 0;

function namesOnly(itemId: ItemId, page: Page, span: Span): boolean {
  const named = new Set(mentionsIn(page, span).map((mention) => mention.itemId));
  // "$5,000 each occurrence" after another name says how that cover is counted.
  if (named.size > 1) named.delete('each_occurrence');
  // "Contents are valued at replacement cost" names what the valuation applies to.
  const item: CoverageItem = catalogue[itemId];
  if (item.type === 'choice') for (const cover of item.termOf ?? []) named.delete(cover);
  return named.size === 1 && named.has(itemId);
}

/** The different values of the item's own kind that lie completely inside the passage. */
function valuesIn(itemId: ItemId, page: Page, span: Span): (number | string | true)[] {
  const item: CoverageItem = catalogue[itemId];
  const passage = page.text.slice(span.start, span.end);
  if (item.type === 'choice') {
    return item.worstToBest
      .filter(({ label }) => passage.toLowerCase().includes(label.toLowerCase()))
      .map(({ value }) => value);
  }
  if (item.type === 'included') {
    // "not included" is not a yes.
    return inclusion.test(passage.replace(new RegExp(exclusion, 'gi'), '')) ? [true] : [];
  }
  const values = page.amounts
    .filter(({ unit, start, end }) => unit === item.type && start >= span.start && end <= span.end)
    .map(({ value }) => value);
  return [...new Set(values)];
}

function indexPage(pageText: string): Page {
  const text = flatten(pageText);
  const lines: Span[] = [];
  let start = 0;
  for (const line of pageText.split('\n')) {
    lines.push({ start, end: start + line.length });
    start += line.length + 1;
  }
  return { text, lines, mentions: findMentions(text), amounts: findAmounts(text) };
}

/**
 * Spaces and line breaks become one space, and curly quotes and long dashes become plain ones. Page
 * text has been tidied already, so there every character keeps its place and positions stay valid.
 */
export const flatten = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑–—]/g, '-');

/** Page text with single spaces and no empty lines. Line breaks stay. */
export const tidy = (text: string) =>
  text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

/** Every place the quote stands as whole words. */
function findQuote({ text }: Page, quote: string): Span[] {
  const spans: Span[] = [];
  for (let at = text.indexOf(quote); at !== -1; at = text.indexOf(quote, at + 1)) {
    const end = at + quote.length;
    if (!insideWord(text, at) && !insideWord(text, end)) spans.push({ start: at, end });
  }
  return spans;
}

const insideWord = (text: string, at: number) =>
  /^[\p{L}\p{N}]{2}$/u.test(text.slice(at - 1, at + 1));

function findAnywhere(pages: Page[], quote: string): Source | undefined {
  for (const [index, page] of pages.entries()) {
    const [span] = findQuote(page, quote);
    if (span) return { page: index + 1, ...span };
  }
  return undefined;
}

/** The passage, extended to the start and end of the lines it touches. */
function lineAround({ lines }: Page, span: Span): Span {
  const touched = lines.filter((line) => line.start < span.end && line.end > span.start);
  return { start: touched[0]?.start ?? span.start, end: touched.at(-1)?.end ?? span.end };
}
