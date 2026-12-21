import type { Counts } from '@parity/contracts';
import { labelOf } from '@parity/coverage';
import type { Finding } from '@parity/coverage';
import { useEffect, useRef, useState } from 'react';

import { CoverStrip } from '../CoverStrip';
import { changeText, resultLabel } from './wording';

interface Props {
  counts: Counts;
  total: number;
  /** The items that are lost, reduced or unclear. */
  problems: readonly Finding[];
}

/** The covers of a quote. Pointing at a block of something worse, or pressing it, tells which one. */
export function AgentStrip({ counts, total, problems }: Props) {
  /** The block whose note is open, such as `lost-0`. */
  const [open, setOpen] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  // A press anywhere else closes it.
  useEffect(() => {
    if (open === null) return;
    const close = (event: PointerEvent) => {
      if (!strip.current || !event.composedPath().includes(strip.current)) setOpen(null);
    };
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);

  return (
    <CoverStrip
      ref={strip}
      counts={counts}
      total={total}
      blockProps={(kind, index) => {
        const finding = problems.filter(({ result }) => result === kind)[index];
        if (!finding) return {};
        const key = `${kind}-${index}`;
        return {
          // A finger also enters and leaves, and a press then opens the note.
          onPointerEnter: ({ pointerType }) => {
            if (pointerType !== 'touch') setOpen(key);
          },
          onPointerLeave: ({ pointerType }) => {
            if (pointerType !== 'touch') setOpen((now) => (now === key ? null : now));
          },
          onClick: () => {
            setOpen(key);
          },
          children: open === key && (
            <span className="strip-note">
              <About {...finding} />
            </span>
          ),
        };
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
