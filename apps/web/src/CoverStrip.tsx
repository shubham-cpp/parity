import type { Counts } from '@parity/contracts';
import type { ComponentProps, Ref } from 'react';

export type Worse = 'lost' | 'reduced' | 'unclear';

interface Props {
  counts: Counts;
  total: number;
  ref?: Ref<HTMLDivElement>;
  /** More for the block of something worse: the one at `index` among those of its kind. */
  blockProps?: (kind: Worse, index: number) => ComponentProps<'span'>;
}

/**
 * One block for each item, worst first. What stands beside it says the same in words, so nothing
 * depends on seeing it or on pointing at a block.
 */
export function CoverStrip({ counts, total, ref, blockProps }: Props) {
  const worse = (['lost', 'reduced', 'unclear'] as const).flatMap((kind) =>
    Array.from({ length: counts[kind] }, (_, index) => ({ kind, index })),
  );
  const better = counts.improved + counts.gained;
  return (
    <div ref={ref} className="strip" aria-hidden>
      {worse.map(({ kind, index }) => (
        <span key={`${kind}-${index}`} {...blockProps?.(kind, index)} className={`strip-${kind}`} />
      ))}
      {Array.from({ length: total - worse.length }, (_, index) => (
        <span key={index} className={index < better ? 'strip-better' : undefined} />
      ))}
    </div>
  );
}
