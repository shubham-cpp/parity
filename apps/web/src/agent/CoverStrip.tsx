import type { Counts } from '@parity/contracts';
import { labelOf, type Finding } from '@parity/coverage';
import { Tooltip } from 'antd';
import { changeText, resultLabel } from './wording';

interface Props {
  counts: Counts;
  total: number;
  /** The items that are lost, reduced or unclear. */
  problems: readonly Finding[];
}

/**
 * One block for each item, worst first. The counts and the names beside it say the same in words, so
 * nothing depends on pointing at a block.
 */
export function CoverStrip({ counts, total, problems }: Props) {
  const { lost, reduced, unclear, improved, gained } = counts;
  const worse = (['lost', 'reduced', 'unclear'] as const).flatMap((kind) => {
    const findings = problems.filter(({ result }) => result === kind);
    return Array.from({ length: { lost, reduced, unclear }[kind] }, (_, index) => ({
      kind,
      finding: findings[index],
    }));
  });
  const better = improved + gained;
  return (
    <div className="strip" aria-hidden>
      {worse.map(({ kind, finding }, index) => (
        <Tooltip key={index} title={finding && <About {...finding} />} trigger={['hover', 'click']}>
          <span className={`strip-${kind}`} />
        </Tooltip>
      ))}
      {Array.from({ length: total - worse.length }, (_, index) => (
        <span key={index} className={index < better ? 'strip-better' : 'strip-same'} />
      ))}
    </div>
  );
}

function About({ itemId, result, current, quote }: Finding) {
  return (
    <>
      <strong>
        {labelOf(itemId)}: {resultLabel(itemId, result).toLowerCase()}
      </strong>
      <br />
      {changeText(itemId, current, quote)}
    </>
  );
}
