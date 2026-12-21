import { useEffect, useRef } from 'react';

import type { Chapter } from './chapters';
import { PREMIUM_CHAPTER } from './form-state';

interface Props {
  chapters: readonly Chapter[];
  current: string;
  /** Questions without an answer, by id. */
  open: ReadonlySet<string>;
  /** Questions that an answer in another chapter brought up, and that the agent has not seen yet. */
  unseen: ReadonlySet<string>;
  onOpen: (id: string) => void;
}

function progressOf(id: string, left: number, total: number) {
  if (left === 0) return '✓ Done';
  if (id === PREMIUM_CHAPTER) return 'Optional';
  return `${total - left} of ${total}`;
}

/** The parts of the form, and how far each one is. */
export function Chapters({ chapters, current, open, unseen, onOpen }: Props) {
  const list = useRef<HTMLOListElement>(null);
  // A phone shows only some of them at once. The open one stands in the middle.
  useEffect(() => {
    const bar = list.current;
    const here = bar?.querySelector<HTMLElement>('[aria-current]');
    if (bar && here) {
      bar.scrollLeft = here.offsetLeft - bar.offsetLeft - (bar.clientWidth - here.offsetWidth) / 2;
    }
  }, [current]);
  return (
    <nav aria-label="Parts of the form">
      <ol ref={list} className="chapters">
        {chapters.map(({ id, title, questions }) => {
          const left = questions.filter(({ question }) => open.has(question.id)).length;
          const added = questions.filter(({ question }) => unseen.has(question.id)).length;
          return (
            <li key={id}>
              <button
                type="button"
                className="chapter"
                aria-current={id === current ? 'step' : undefined}
                onClick={() => {
                  onOpen(id);
                }}
              >
                <span className="chapter-title">{title}</span>{' '}
                <span className="chapter-state">
                  {progressOf(id, left, questions.length)}
                  {added > 0 && <strong>, {added} new</strong>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
