import type { Mention, Source } from '@parity/contracts';
import { catalogue, type CoverageItem, type ItemId, type Value } from '@parity/coverage';
import { findAmounts } from './amounts.js';
import { about, findIn, namesIn, overlaps, type Doc, type Line } from './document.js';
import {
  cap,
  change,
  changed,
  exclusion,
  general,
  otherCover,
  pattern,
  startsEndorsement,
  wordings,
} from './wording.js';

/** The line without other items, and without "for one occurrence" when it names only those. */
function withoutCount(itemId: ItemId, line: Line): string {
  const text = about(itemId, line);
  const namesOnlyOthers = line.names.length > 0 && !line.names.some((n) => n.itemId === itemId);
  if (itemId !== 'each_occurrence' || !namesOnlyOthers) return text;
  return text.replace(/\b(?:any one|each|one|per) occurrence\b/gi, (found) =>
    ' '.repeat(found.length),
  );
}

/**
 * The other lines that the agent may want to read, the most important first: those that may change
 * the value, then those with words that change something or leave something out. In a line that
 * changes something, a name inside another one counts too: "The spoilage deductible and limit are now
 * $1,000". Apart from that, "the spoilage limit is the most we pay for one occurrence" is not about
 * the limit for each occurrence.
 */
export function otherLines(
  itemId: ItemId,
  value: Value,
  doc: Doc,
  source: Source | null,
): Mention[] {
  const found = findIn(doc, itemId, (line) =>
    change.test(line.text) ? line.text : withoutCount(itemId, line),
  );
  const isSource = (line?: Line) => line && source && overlaps(line, source);
  const others: { rank: number; mention: Mention }[] = [];
  for (const [index, line] of doc.lines.entries()) {
    const shown = others.at(-1)?.mention;
    if (shown && overlaps(line, shown)) continue;
    const place = found.find((place) => overlaps(line, place));
    if (isSource(line) || !place) continue;
    // A small letter means that the sentence goes on, and "is replaced by" may be in that part.
    const next = doc.lines[index + 1];
    const goesOn = next?.page === line.page && /^[a-z]/.test(next.text) && !isSource(next);
    const text = goesOn ? `${line.text} ${next.text}` : line.text;
    const rank = change.test(text) ? 1 : exclusion.test(text) ? 2 : 3;
    const { page } = line;
    const isEndorsement = doc.lines.some(
      (other, at) => at <= index && other.page === page && startsEndorsement.test(other.text),
    );
    const start = sentenceStart(doc, line, place, [source, shown]);
    const full = (doc.pages[page - 1] ?? '').slice(start, line.start) + text;
    const mayChange = mayChangeValue(itemId, value, full, isEndorsement);
    const end = goesOn && (mayChange || rank < 3) ? next.end : line.end;
    others.push({ rank: mayChange ? 0 : rank, mention: { page, start, end, mayChange } });
  }
  return others.sort((a, b) => a.rank - b.rank).map(({ mention }) => mention);
}

/** A line that begins inside a sentence is shown from where the sentence about the item begins. */
function sentenceStart(doc: Doc, line: Line, place: Source, taken: (Source | null | undefined)[]) {
  if (!/^[a-z]/.test(line.text)) return line.start;
  const before = (doc.pages[line.page - 1] ?? '').slice(0, Math.max(place.start, line.start));
  const start = [...before.matchAll(/[.:] (?=[A-Z\d])/g)].at(-1);
  if (!start) return line.start;
  const at = start.index + start[0].length;
  const isTaken = taken.some((other) => other?.page === line.page && other.end > at);
  return isTaken || line.start - at > 300 ? line.start : at;
}

/**
 * Whether another line can make the value wrong: it changes something, leaves out all of the item, or
 * states another value for it. "Water backup caused by a flood is not covered" is about one case, so
 * it stays a line to read. A wording that nobody thought of can slip through.
 */
function mayChangeValue(itemId: ItemId, value: Value, text: string, isEndorsement: boolean) {
  const { name, any } = wordings[itemId];
  const own = new RegExp(`(?<!\\w)(?:${name}|(?:${any})\\w*)`, 'gi');
  return text.split(/(?<=[.;!?]) (?=["(]?[A-Z\d])/).some((sentence) => {
    const names = namesIn(sentence, 0);
    if (sentence.search(own) === -1 && names.length > 0) return false;
    if (changed.test(sentence)) return true;
    const denies = exclusion.test(sentence.replace(cap, ''));
    if (denies && isEndorsement) return true;
    const rest = sentence.replace(cap, '').replace(own, '');
    if (denies && value.status !== 'not_included' && isGeneral(rest)) return true;
    return statesAnother(itemId, value, sentence, isGeneral(rest));
  });
}

const isGeneral = (text: string) =>
  !/[a-z]/i.test(
    text
      .replace(/\b[A-Z]{2,4} \d[\d ]*/g, '') // a form number
      .replace(new RegExp(exclusion, 'gi'), '')
      .replace(general, ''),
  );

/** A different amount beside the item's name, or the other choice. */
function statesAnother(itemId: ItemId, value: Value, sentence: string, isPlain: boolean): boolean {
  const item: CoverageItem = catalogue[itemId];
  const stated = value.status === 'stated' ? value.value : null;
  if (item.type === 'choice') {
    const other = item.worstToBest.find(
      (option) => option.value !== stated && pattern(option.label).test(sentence),
    );
    if (!other) return false;
    const rest = namesIn(sentence, 0).reduce(
      (left, { start, end }) => left.replace(sentence.slice(start, end), ''),
      sentence,
    );
    return isGeneral(rest.replace(pattern(other.label), '').replace(/valu\w+/gi, ''));
  }
  const amounts = findAmounts(sentence).filter(({ unit }) => unit === item.type);
  const isOtherCover = !itemId.includes('deductible') && otherCover.test(sentence);
  if (amounts.length === 0 || isOtherCover) return false;
  const names = namesIn(sentence, 0);
  const named = names.find((name) => name.itemId === itemId);
  if (!named) return isPlain && amounts.some((amount) => amount.value !== stated);
  // "Contents $60,000 $1,240": what stands behind the limit is its premium.
  const next = names.filter(({ start }) => start >= named.end).map(({ start }) => start);
  const after = amounts.find(({ start }) => start >= named.end && start < Math.min(...next));
  const before = amounts.findLast(
    ({ end }) => end <= named.start && !/[,;:]/.test(sentence.slice(end, named.start)),
  );
  const amount = after ?? before;
  return amount !== undefined && amount.value !== stated;
}
