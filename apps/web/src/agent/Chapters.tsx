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

/** The parts of the form, and how far each one is. */
export function Chapters({ chapters, current, open, unseen, onOpen }: Props) {
  return (
    <nav aria-label="Parts of the form">
      <ol className="chapters">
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
                  {left === 0
                    ? '✓ Done'
                    : id === PREMIUM_CHAPTER
                      ? 'Optional'
                      : `${questions.length - left} of ${questions.length}`}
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
