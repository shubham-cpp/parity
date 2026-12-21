import type { Counts } from '@parity/contracts';
import { Fragment } from 'react';
import type { ReactElement } from 'react';

export type Worse = 'lost' | 'reduced' | 'unclear';

interface Props {
  counts: Counts;
  total: number;
  /** What to put around the block of something worse: the one at `index` among those of its kind. */
  renderAround?: (block: ReactElement, kind: Worse, index: number) => ReactElement;
}

const asItIs = (block: ReactElement) => block;

/**
 * One block for each item, worst first. What stands beside it says the same in words, so nothing
 * depends on seeing it or on pointing at a block.
 */
export function CoverStrip({ counts, total, renderAround = asItIs }: Props) {
  const worse = (['lost', 'reduced', 'unclear'] as const).flatMap((kind) =>
    Array.from({ length: counts[kind] }, (_, index) => ({ kind, index })),
  );
  const better = counts.improved + counts.gained;
  return (
    <div className="strip" aria-hidden>
      {worse.map(({ kind, index }) => (
        <Fragment key={`${kind}-${index}`}>
          {renderAround(<span className={`strip-${kind}`} />, kind, index)}
        </Fragment>
      ))}
      {Array.from({ length: total - worse.length }, (_, index) => (
        <span key={index} className={index < better ? 'strip-better' : undefined} />
      ))}
    </div>
  );
}
