import type { Counts } from '@parity/contracts';
import { labelOf } from '@parity/coverage';
import type { Finding } from '@parity/coverage';
import { Tooltip } from 'antd';

import { CoverStrip } from '../CoverStrip';
import { changeText, resultLabel } from './wording';

interface Props {
  counts: Counts;
  total: number;
  /** The items that are lost, reduced or unclear. */
  problems: readonly Finding[];
}

/** The covers of a quote. Pointing at a block of something worse tells which one it is. */
export function AgentStrip({ counts, total, problems }: Props) {
  return (
    <CoverStrip
      counts={counts}
      total={total}
      renderAround={(block, kind, index) => {
        const finding = problems.filter(({ result }) => result === kind)[index];
        return (
          <Tooltip title={finding && <About {...finding} />} trigger={['hover', 'click']}>
            {block}
          </Tooltip>
        );
      }}
    />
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
