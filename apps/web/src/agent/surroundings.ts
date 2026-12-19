import type { Source } from '@parity/contracts';

interface Line extends Source {
  text: string;
}

/** What stands around a source, so that it can be read in its place. */
export interface Surroundings {
  /** The part of the policy it is in, such as "Section II. Liability". Only when that is numbered. */
  heading: string | null;
  before: Line[];
  /** The whole lines that the source touches. */
  lines: Line[];
  after: Line[];
}

const numberedHeading =
  /^(?:section|part|article|chapter|schedule|endorsement)\s+(?:[ivx]+|\d+|[a-z])\b[^$]{0,60}$/i;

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
   * One line, also when that is on another page. The first or last line of a page may only be a page
   * number, so then the next one is shown too.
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
    return step === 1 ? found : found.reverse();
  };

  return {
    heading: all.slice(0, first).findLast(({ text }) => numberedHeading.test(text))?.text ?? null,
    before: around(first - 1, -1),
    lines: all.slice(first, last + 1),
    after: around(last + 1, 1),
  };
}
