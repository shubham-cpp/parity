import type { Source } from '@parity/contracts';

interface Line extends Source {
  text: string;
}

/** What stands around a source, so that it can be read in its place. */
interface Surroundings {
  /** The part of the policy it is in, such as "Section II. Liability", when a title says so. */
  heading: string | null;
  before: Line[];
  /** The whole lines that the source touches. */
  lines: Line[];
  after: Line[];
}

const numberedHeading =
  /^(?:section|part|article|chapter|schedule|endorsement)\s+(?:[ivx]+|\d+|[a-z])\b[^$]{0,60}$/i;

/**
 * A part can also begin without a number: "Liability conditions" or "Change endorsement (NM 30
 * 02)". A new page alone begins nothing, since a part can go on there.
 */
const plainTitles = [
  /^[A-Z][\w-]*(?: [\w-]+){0,5} (?:conditions|definitions|endorsement|exclusions?)(?: \([^()]+\))?$/,
  /^[A-Z][\w-]*(?: [\w-]+){0,5} \([A-Z]{2,4} \d[\d ]*\)$/, // a form number at the end
  /^changes to (?:this|the|your) policy$/i,
];
/** It ends the part before it, and what follows the list is in no part that we know. */
const listOfForms = /^(?:forms and endorsements|schedule of forms)\b[^.$]{0,40}$/i;
const formNumber = /^[A-Z]{2,4} \d/; // a row in the list of forms, not the form itself

const isTitle = (text: string) =>
  numberedHeading.test(text) ||
  (!formNumber.test(text) && plainTitles.some((title) => title.test(text)));

function headingAbove(lines: Line[]): string | null {
  const last = lines.findLast(({ text }) => isTitle(text) || listOfForms.test(text))?.text;
  return last && !listOfForms.test(last) ? last : null;
}

export function surroundingsOf(pages: readonly string[], source: Source): Surroundings {
  const all = pages.flatMap((text, index) => {
    let start = 0;
    return text.split('\n').map((line): Line => {
      const found = { page: index + 1, start, end: start + line.length, text: line };
      start = found.end + 1;
      return found;
    });
  });
  const touched = ({ page, start, end }: Line) =>
    page === source.page && start < source.end && end > source.start;
  const first = all.findIndex(touched);
  const last = all.findLastIndex(touched);

  /**
   * One line, also when that is on another page. The first or last line of a page may only be a
   * page number, so then the next one is shown too.
   */
  const around = (from: number, step: 1 | -1) => {
    const found: Line[] = [];
    for (let at = from; found.length < 3; at += step) {
      const line = all[at];
      if (!line) break;
      found.push(line);
      const isEdge = line.page !== all[at - 1]?.page || line.page !== all[at + 1]?.page;
      if (!isEdge) break;
    }
    return step === 1 ? found : found.toReversed();
  };

  return {
    heading: headingAbove(all.slice(0, first)),
    before: around(first - 1, -1),
    lines: all.slice(first, last + 1),
    after: around(last + 1, 1),
  };
}
