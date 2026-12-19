import type { Source } from '@parity/contracts';
import { Button } from 'antd';
import { useEffect, type RefObject } from 'react';

interface Props {
  ref: RefObject<HTMLDivElement | null>;
  pages: string[];
  source: Source | null;
  itemLabel: string | null;
  onBack: () => void;
}

/** The text of the policy, with the source of the open item marked. */
export function PolicyText({ ref, pages, source, itemLabel, onBack }: Props) {
  useEffect(() => {
    const box = ref.current;
    const mark = box?.querySelector('mark');
    if (!box || !mark) return;
    // Moves only this box. `scrollIntoView` would move the page under the agent's hands as well.
    const distance = mark.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTop += distance - box.clientHeight / 3;
  }, [ref, source]);

  return (
    <section className="policy-text" aria-labelledby="policy-text">
      <h2 id="policy-text" className="section-title">
        Policy text
      </h2>
      <p className="section-note">
        {source && itemLabel
          ? `The source for “${itemLabel}” is marked on page ${source.page}.`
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
      {source && itemLabel && (
        <div className="back-to-item">
          <Button onClick={onBack}>Back to {itemLabel}</Button>
        </div>
      )}
    </section>
  );
}
