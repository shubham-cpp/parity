import type { Source } from '@parity/contracts';
import { isItemId } from '@parity/coverage';
import type { ItemId } from '@parity/coverage';

import { pattern, wordings } from './wording.js';

/** One line of the document. Positions are those in its page. */
export interface Line extends Source {
  text: string;
  /** The items it names in full. Null for words that only look like a name. */
  names: { itemId: ItemId | null; start: number; end: number }[];
}

export interface Doc {
  /** Page texts in which a line break is a space, so a quote may run over several lines. */
  pages: string[];
  lines: Line[];
}

export function readDocument(pageTexts: readonly string[]): Doc {
  const lines = pageTexts.flatMap((pageText, index) => {
    let start = 0;
    return pageText.split('\n').map((original): Line => {
      const text = flatten(original);
      const line = { page: index + 1, start, end: start + text.length, text };
      start = line.end + 1;
      return { ...line, names: namesIn(text, line.start) };
    });
  });
  return { pages: pageTexts.map(flatten), lines };
}

/** Replaces a part with spaces, so every other position still fits. */
export const cut = (text: string, start: number, end: number) =>
  text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);

/** Where the text names an item in full. */
export function namesIn(text: string, lineStart: number): Line['names'] {
  let rest = text;
  const names: Line['names'] = [];
  // The order of `wordings`: what belongs to one name is not used for a later one.
  for (const itemId of Object.keys(wordings).filter(isItemId)) {
    rest = rest.replace(pattern(wordings[itemId].name, 'g'), (found, at: number) => {
      const start = lineStart + at;
      names.push({ itemId, start, end: start + found.length });
      return ' '.repeat(found.length);
    });
  }
  // In "Deductible: $1,000 per occurrence" the last words only say how the deductible is counted.
  const isUnit = ({ itemId, start }: Line['names'][number]) =>
    itemId === 'each_occurrence' &&
    /\$[\d,.]+ $/.test(text.slice(0, start - lineStart)) &&
    (/deductible/i.test(text) || names.some((name) => name.itemId !== itemId));
  return names.map((name) => (isUnit(name) ? { ...name, itemId: null } : name));
}

/** The line without the names of all other items. */
export const about = (itemId: ItemId, { text, start, names }: Line) =>
  names
    .filter((name) => name.itemId !== itemId)
    .reduce((left, name) => cut(left, name.start - start, name.end - start), text);

/** Every place that is about the item, however it is worded. */
export const mentionsOf = (itemId: ItemId, doc: Doc): Source[] =>
  findIn(doc, itemId, (line) => about(itemId, line));

export function findIn(
  { pages, lines }: Doc,
  itemId: ItemId,
  textOf: (line: Line) => string,
): Source[] {
  const { name, any } = wordings[itemId];
  // Only the start has to be a whole word: "spoil" also finds "spoiled".
  const words = new RegExp(`(?<!\\w)(?:${name}|${any})`, 'gi');
  return pages.flatMap((_, index) => {
    const page = index + 1;
    const text = lines
      .filter((line) => line.page === page)
      .map(textOf)
      .join('\n')
      // "con-⏎tents" is one word. The two characters move behind it, so later positions still fit.
      .replaceAll(/(\p{Ll})-\n(\p{Ll}+)/gu, '$1$2  ')
      .replaceAll('\n', ' ');
    return [...text.matchAll(words)].map(({ 0: found, index: start }) => ({
      page,
      start,
      end: start + found.length,
    }));
  });
}

export const overlaps = (a: Source, b: Source) =>
  a.page === b.page && a.start < b.end && a.end > b.start;

/**
 * Spaces and line breaks become one space, and curly quotes and long dashes become plain ones. Page
 * text has been tidied already, so there every character keeps its place and positions stay valid.
 */
export const flatten = (text: string) =>
  text
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/[“”]/g, '"')
    .replaceAll(/[‐‑–—]/g, '-');

/**
 * Page text with single spaces and no empty lines. Line breaks stay. Joined letters such as "ﬀ"
 * become plain ones and invisible characters go, so that a word is found however the PDF writes
 * it.
 */
export const tidy = (text: string) =>
  text
    .normalize('NFKC')
    .replaceAll(/\u00AD(?=\s*\n)/g, '-') // a soft hyphen shows only at the end of a line
    .replaceAll(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '')
    .split('\n')
    .map((line) => line.replaceAll(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
