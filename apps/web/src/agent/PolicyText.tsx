import type { Source } from '@parity/contracts';
import { labelOf, type ItemId } from '@parity/coverage';
import { Button } from 'antd';
import { useEffect, useRef } from 'react';

/** The part of the text to mark. */
export interface Shown {
  itemId: ItemId;
  /** Null when there is no line to mark. */
  source: Source | null;
  /** Whether the agent asked to go there, or only looked at the item. */
  jump: boolean;
}

interface Props {
  pages: string[];
  shown: Shown | null;
  onBack: (itemId: ItemId) => void;
}

/**
 * How far to scroll for a line that is `down` from the top of the box, or a little less, so that the box
 * never starts in the middle of a line.
 */
function wholeLine(box: HTMLElement, mark: HTMLElement, down: number): number {
  const text = mark.closest('.sheet-text') ?? mark;
  const first = text.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  const height = parseFloat(getComputedStyle(text).lineHeight);
  const most = Math.min(box.scrollTop + down, box.scrollHeight - box.clientHeight);
  // Above the text is only the number of its page.
  if (most < first) return first;
  return first + Math.floor((most - first) / height) * height;
}

/** The text of the policy, with the source of one item marked. */
export function PolicyText({ pages, shown, onBack }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const source = shown?.source;

  useEffect(() => {
    const box = ref.current;
    const mark = box?.querySelector('mark');
    if (!box || !mark) return;
    if (getComputedStyle(box).overflowY === 'auto') {
      // On a wide screen the text is beside the item and scrolls by itself. `scrollIntoView` would
      // move the page under the agent's hands as well.
      const { top, bottom } = mark.getBoundingClientRect();
      const { top: start } = box.getBoundingClientRect();
      const isInView = top >= start && bottom <= start + box.clientHeight;
      if (!isInView) box.scrollTop = wholeLine(box, mark, top - start - box.clientHeight / 3);
    } else if (shown?.jump) {
      mark.scrollIntoView({ block: 'center' });
      mark.focus({ preventScroll: true });
    }
  }, [shown]);

  return (
    <section className="policy-text" aria-labelledby="policy-text">
      <h2 id="policy-text" tabIndex={-1}>
        Policy text
      </h2>
      <p className="section-note">
        {shown
          ? source
            ? `For “${labelOf(shown.itemId)}”, a line on page ${source.page} is marked.`
            : `There is no line to mark for “${labelOf(shown.itemId)}”.`
          : 'All text in the PDF, also text that is hidden on the page.'}
      </p>
      {/* Focusable, so that it can be scrolled with the keyboard. */}
      <div ref={ref} className="sheets" role="region" aria-label="Pages" tabIndex={0}>
        {pages.map((text, index) => (
          <article key={index} className="sheet" aria-label={`Page ${index + 1}`}>
            <p className="sheet-number">
              Page {index + 1} of {pages.length}
            </p>
            {/* React writes this as text. Markup inside a policy does nothing. */}
            <div className="sheet-text">
              {source?.page === index + 1 ? (
                <>
                  {text.slice(0, source.start)}
                  <mark tabIndex={-1}>{text.slice(source.start, source.end)}</mark>
                  {text.slice(source.end)}
                </>
              ) : (
                text || 'This page has no text.'
              )}
            </div>
          </article>
        ))}
      </div>
      {shown && (
        <div className="bottom-bar back-to-item">
          <Button
            onClick={() => {
              onBack(shown.itemId);
            }}
          >
            Back to {labelOf(shown.itemId)}
          </Button>
        </div>
      )}
    </section>
  );
}
