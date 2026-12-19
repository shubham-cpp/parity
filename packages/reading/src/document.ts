import type { Source } from '@parity/contracts';
import { catalogue, type ItemId } from '@parity/coverage';
import { findAmounts, type Amount } from './amounts.js';
import {
  beforeName,
  exclusion,
  inclusion,
  onlyWords,
  otherCover,
  pattern,
  wordings,
} from './wording.js';

/** One line of the document. Positions are those in its page. */
export interface Line extends Source {
  text: string;
  /** The items it names in full. */
  names: ItemId[];
  /** Whether it names one of them, or another cover. */
  named: boolean;
  /** Whether that name comes first, with only neutral words and amounts before it. */
  startsWithName: boolean;
  /** Amounts that touch the line, with their place in the page: "$2" may go on with "million". */
  amounts: Amount[];
  /** Whether it has anything that could be the value of some item. */
  hasValue: boolean;
  /** The text with the names of all other items blanked out, so every position still fits. */
  about: (itemId: ItemId) => string;
}

export interface Doc {
  /** Page texts in which a line break is a space, so a quote may run over several lines. */
  pages: string[];
  lines: Line[];
  /** The lines without what is printed at the top or bottom of each page. */
  body: Line[];
}

export function readDocument(pageTexts: readonly string[]): Doc {
  const lines = pageTexts.map((pageText, index) => {
    const amounts = findAmounts(flatten(pageText));
    let start = 0;
    return pageText.split('\n').map((text) => {
      const line = readLine(flatten(text), index + 1, start, amounts);
      start = line.end + 1;
      return line;
    });
  });
  // "Page 1 of 3" is the same line as "Page 2 of 3".
  const edges = lines.flatMap((onPage) => [...new Set([onPage[0], onPage.at(-1)])]);
  const shape = (line?: Line) => line?.text.replace(/\d+/g, '#');
  const repeated = (line: Line) =>
    !line.named &&
    edges.includes(line) &&
    edges.some((edge) => edge !== line && shape(edge) === shape(line));
  return {
    pages: pageTexts.map(flatten),
    lines: lines.flat(),
    body: lines.flat().filter((line) => !repeated(line)),
  };
}

const choices = Object.values(catalogue).flatMap((item) =>
  item.type === 'choice' ? item.worstToBest.map(({ label }) => label) : [],
);
const choice = new RegExp(choices.join('|'), 'i');
const blank = (found: string) => ' '.repeat(found.length);
/** Replaces a part with spaces, so every other position still fits. */
export const cut = (text: string, start: number, end: number) =>
  text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);

function readLine(text: string, page: number, start: number, inPage: Amount[]): Line {
  const end = start + text.length;
  const amounts = inPage.filter((amount) => amount.start < end && amount.end > start);
  let rest = text;
  let names: { itemId: ItemId; at: number; length: number }[] = [];
  // The order of `wordings`: what belongs to one name is not used for a later one.
  for (const itemId of Object.keys(wordings) as ItemId[]) {
    rest = rest.replace(pattern(wordings[itemId].name, 'g'), (found, at: number) => {
      names.push({ itemId, at, length: found.length });
      return blank(found);
    });
  }
  // In "Deductible: $1,000 per occurrence" the last words say how the deductible is counted.
  let unit = (about: string) => about;
  if (/deductible/i.test(text) || names.some(({ itemId }) => itemId !== 'each_occurrence')) {
    unit = (about) =>
      about.replace(/(?<=\$[\d,.]+ )(?:each|per|any one) occurrence/gi, (found) => blank(found));
    const counted = unit(text);
    names = names.filter(({ at }) => counted[at] !== ' ');
  }
  const other = text.search(otherCover);
  const nameAt = Math.min(...names.map(({ at }) => at), other === -1 ? Infinity : other);
  const withoutAmounts = amounts.reduce(
    (left, amount) =>
      cut(left, Math.max(amount.start - start, 0), Math.min(amount.end, end) - start),
    text,
  );
  return {
    page,
    start,
    end,
    text,
    names: names.map(({ itemId }) => itemId),
    named: nameAt !== Infinity,
    startsWithName: nameAt !== Infinity && onlyWords(withoutAmounts.slice(0, nameAt), beforeName),
    amounts,
    hasValue:
      amounts.length > 0 || choice.test(text) || inclusion.test(text) || exclusion.test(text),
    about: (itemId) =>
      names
        .filter((name) => name.itemId !== itemId)
        .reduce((left, { at, length }) => cut(left, at, at + length), unit(text)),
  };
}

/** Every place that could be about the item, however it is worded. */
export function mentionsOf(itemId: ItemId, { pages, lines }: Doc): Source[] {
  return pages.flatMap((_, index) => {
    const page = index + 1;
    const text = lines
      .filter((line) => line.page === page)
      .map((line) => line.about(itemId))
      .join(' ');
    // Only the start has to be a whole word: "spoil" also finds "spoiled".
    const any = new RegExp(`(?<!\\w)(?:${wordings[itemId].any})`, 'gi');
    return [...text.matchAll(any)].map(({ 0: found, index: start }) => ({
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
