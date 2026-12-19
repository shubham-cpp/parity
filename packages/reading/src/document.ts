import type { Mention, Source } from '@parity/contracts';
import type { ItemId } from '@parity/coverage';
import { change, exclusion, pattern, wordings } from './wording.js';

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

function namesIn(text: string, lineStart: number): Line['names'] {
  let rest = text;
  const names: Line['names'] = [];
  // The order of `wordings`: what belongs to one name is not used for a later one.
  for (const itemId of Object.keys(wordings) as ItemId[]) {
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
const about = (itemId: ItemId, { text, start, names }: Line) =>
  names
    .filter((name) => name.itemId !== itemId)
    .reduce((left, name) => cut(left, name.start - start, name.end - start), text);

/** The same, and without "for one occurrence" when the line names only other items. */
function withoutCount(itemId: ItemId, line: Line): string {
  const text = about(itemId, line);
  const namesOnlyOthers = line.names.length > 0 && !line.names.some((n) => n.itemId === itemId);
  if (itemId !== 'each_occurrence' || !namesOnlyOthers) return text;
  return text.replace(/\b(?:any one|each|one|per) occurrence\b/gi, (found) =>
    ' '.repeat(found.length),
  );
}

/** Every place that is about the item, however it is worded. */
export const mentionsOf = (itemId: ItemId, doc: Doc): Source[] =>
  findIn(doc, itemId, (line) => about(itemId, line));

/**
 * The other lines that the agent may want to read, the most important first: those that change
 * something, then those that leave something out. In a line that changes something, a name inside
 * another one counts too: "The spoilage deductible and limit are now $1,000". Apart from that, "the
 * spoilage limit is the most we pay for one occurrence" is not about the limit for each occurrence.
 */
export function otherLines(itemId: ItemId, doc: Doc, source: Source | null): Mention[] {
  const found = findIn(doc, itemId, (line) =>
    change.test(line.text) ? line.text : withoutCount(itemId, line),
  );
  const isSource = (line?: Line) => line && source && overlaps(line, source);
  const others: { rank: number; mention: Mention }[] = [];
  for (const [index, line] of doc.lines.entries()) {
    const shown = others.at(-1)?.mention;
    if (shown && overlaps(line, shown)) continue;
    if (isSource(line) || !found.some((place) => overlaps(line, place))) continue;
    // A small letter means that the sentence goes on, and "is replaced by" may be in that part.
    const next = doc.lines[index + 1];
    const goesOn = next?.page === line.page && /^[a-z]/.test(next.text) && !isSource(next);
    const text = goesOn ? `${line.text} ${next.text}` : line.text;
    const rank = change.test(text) ? 0 : exclusion.test(text) ? 1 : 2;
    const { page, start } = line;
    const end = goesOn && rank < 2 ? next.end : line.end;
    others.push({ rank, mention: { page, start, end, mayChange: rank < 2 } });
  }
  return others.sort((a, b) => a.rank - b.rank).map(({ mention }) => mention);
}

function findIn({ pages, lines }: Doc, itemId: ItemId, textOf: (line: Line) => string): Source[] {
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
      .replace(/(\p{Ll})-\n(\p{Ll}+)/gu, '$1$2  ')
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
    .replace(/\s+/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑–—]/g, '-');

/**
 * Page text with single spaces and no empty lines. Line breaks stay. Joined letters such as "ﬀ" become
 * plain ones and invisible characters go, so that a word is found however the PDF writes it.
 */
export const tidy = (text: string) =>
  text
    .normalize('NFKC')
    .replace(/\u00AD(?=\s*\n)/g, '-') // a soft hyphen shows only at the end of a line
    .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
