import type { Counts } from '@parity/contracts';
import { Fragment, type ReactElement } from 'react';

export type Worse = 'lost' | 'reduced' | 'unclear';

interface Props {
  counts: Counts;
  total: number;
  /** What to put around the block of something worse: the one at `index` among those of its kind. */
  around?: (block: ReactElement, kind: Worse, index: number) => ReactElement;
}

/**
 * One block for each item, worst first. What stands beside it says the same in words, so nothing
 * depends on seeing it or on pointing at a block.
 */
export function CoverStrip({ counts, total, around = (block) => block }: Props) {
  const worse = (['lost', 'reduced', 'unclear'] as const).flatMap((kind) =>
    Array.from({ length: counts[kind] }, (_, index) => ({ kind, index })),
  );
  const better = counts.improved + counts.gained;
  return (
    <div className="strip" aria-hidden>
      {worse.map(({ kind, index }) => (
        <Fragment key={`${kind}-${index}`}>
          {around(<span className={`strip-${kind}`} />, kind, index)}
        </Fragment>
      ))}
      {Array.from({ length: total - worse.length }, (_, index) => (
        <span key={index} className={index < better ? 'strip-better' : undefined} />
      ))}
    </div>
  );
}
