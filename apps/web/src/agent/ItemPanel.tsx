import type { Mention, Source } from '@parity/contracts';
import { explanations } from '@parity/coverage';
import { Button } from 'antd';
import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { ItemForm } from './ItemForm';
import type { ItemProps } from './ItemRow';
import { surroundingsOf } from './surroundings';
import { describe, failureText } from './wording';

/** A second press this soon after an item appeared belongs to the item before it. */
const TOO_SOON_MS = 400;

/** The value of one item with its source, and what the agent can do with it. */
export function ItemPanel(props: ItemProps) {
  const { itemId, item, pages, hasCoverage, saving, error, wasSaved } = props;
  const { onShowInText, onConfirm } = props;
  const { value, failure, claimed, source, mentions, confirmed } = item;
  const [correcting, setCorrecting] = useState(false);
  const shownAt = useRef(Infinity);
  useEffect(() => {
    shownAt.current = performance.now();
  }, []);

  // Enter can only accept a value that stands in the policy. To call something unknown or not covered,
  // the agent has to choose that, because a wrong "Not covered" would hide a loss.
  const mustChoose = value.status !== 'stated' && !confirmed;
  const [hadToChoose] = useState(mustChoose); // keeps the form when another window confirms the item
  // The page can load what another window confirmed while this form is open.
  const [openedWith] = useState(confirmed);
  const isChangedElsewhere =
    !saving && JSON.stringify(confirmed) !== JSON.stringify(openedWith) && confirmed;
  const about = `${itemId}-about`;

  // The button that had the focus can be gone once the page shows what is stored.
  const hasNews = Boolean(error) || wasSaved || Boolean(isChangedElsewhere);
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasNews || document.activeElement !== document.body) return;
    actions.current?.querySelector<HTMLElement>('[data-first], input:checked, input')?.focus();
  }, [hasNews]);

  return (
    <>
      <div id={about} className="item-about">
        {failure && !confirmed && <p className="item-failure">{failureText[failure]}</p>}
        {claimed && (
          <p>
            Value that was refused: <strong>{describe(itemId, claimed)}</strong>
          </p>
        )}
        {mustChoose && value.status === 'not_included' && (
          <p>
            The AI suggests <strong>{describe(itemId, value)}</strong>. Choose the answer yourself:
            if this is wrong, a loss stays hidden.
          </p>
        )}
        {source && <Excerpt pages={pages} source={source} />}
        <Notes {...props} />
      </div>

      {isChangedElsewhere && (
        <p className="item-failure" role="status">
          This is now {describe(itemId, confirmed.value)}. It was changed in another window.
        </p>
      )}
      {wasSaved && confirmed && (
        <p role="alert">
          The connection was lost for a moment, but{' '}
          <strong>{describe(itemId, confirmed.value)}</strong> was saved.
        </p>
      )}
      <div ref={actions}>
        {hadToChoose || correcting ? (
          <ItemForm
            itemId={itemId}
            canBeAbsent={!hasCoverage}
            initial={confirmed?.value ?? (mustChoose ? null : value)}
            autoFocus={correcting}
            saving={saving}
            error={error}
            onConfirm={onConfirm}
          />
        ) : (
          <div className="item-actions">
            {!confirmed && (
              <Button
                type="primary"
                data-first
                aria-describedby={`${itemId}-row ${about}`}
                loading={saving}
                onFocus={showWholeItem}
                onClick={() => {
                  if (performance.now() - shownAt.current > TOO_SOON_MS) onConfirm(value);
                }}
              >
                Confirm {describe(itemId, value)}
              </Button>
            )}
            <Button
              data-first={confirmed ? true : undefined}
              onClick={() => {
                setCorrecting(true);
              }}
            >
              {confirmed ? 'Change' : 'Correct'}
            </Button>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
          </div>
        )}
      </div>

      {source && (
        <Button
          type="link"
          size="small"
          className="show-in-text"
          disabled={false} // also while everything else is locked
          onClick={() => {
            onShowInText(source);
          }}
        >
          Show in the text
        </Button>
      )}
      {mentions.length > 0 && (
        <OtherLines mentions={mentions} pages={pages} onShowInText={onShowInText} />
      )}
      <p className="item-explanation">{explanations[itemId]}</p>
    </>
  );
}

/** Reaching the button with Tab can leave the source above the screen. A mouse already sees it. */
function showWholeItem({ currentTarget }: FocusEvent<HTMLElement>) {
  if (currentTarget.matches(':focus-visible')) {
    currentTarget.closest('.item')?.scrollIntoView({ block: 'start' });
  }
}

/** The source as it stands in the policy, with the lines around it. */
function Excerpt({ pages, source }: { pages: string[]; source: Source }) {
  const { heading, before, lines, after } = surroundingsOf(pages, source);
  const page = (line: Source) =>
    line.page !== source.page && <small className="excerpt-page">Page {line.page}: </small>;
  return (
    <figure className="excerpt">
      <figcaption>
        Page {source.page}
        {heading && `, under “${heading}”`}
      </figcaption>
      <blockquote>
        {before.map((line) => (
          <p key={`${line.page}-${line.start}`}>
            {page(line)}
            {line.text}
          </p>
        ))}
        {lines.map(({ text, start }) => {
          const from = Math.max(source.start - start, 0);
          const to = Math.max(source.end - start, 0);
          return (
            <p key={start} className="excerpt-line">
              {text.slice(0, from)}
              <mark>{text.slice(from, to)}</mark>
              {text.slice(to)}
            </p>
          );
        })}
        {after.map((line) => (
          <p key={`${line.page}-${line.start}`}>
            {page(line)}
            {line.text}
          </p>
        ))}
      </blockquote>
    </figure>
  );
}

const textOf = (pages: string[], { page, start, end }: Source) =>
  pages[page - 1]?.slice(start, end);

/** Help for looking. When there are none, nothing is said: that is not a sign that all is well. */
function Notes({ item, pages }: ItemProps) {
  const { extra, named, mentions } = item;
  const changes = mentions.filter(({ mayChange }) => mayChange).length;
  // The ones that may change the item come first.
  const first = changes > 0 ? mentions[0] : undefined;
  if (extra.length === 0 && named && mentions.length === 0) return null;
  return (
    <ul className="notes">
      {!named && <li>The marked line does not name this item.</li>}
      {extra.length > 0 && <li>Also on this line: {extra.join(', ')}</li>}
      {first && (
        <li className="note-change">
          May change this, page {first.page}: “{textOf(pages, first)}”
        </li>
      )}
      {mentions.length > (first ? 1 : 0) && (
        <li>
          {mentions.length} other {mentions.length === 1 ? 'line mentions' : 'lines mention'} this
          {changes > 1 && `. ${changes} of them may change it`}
        </li>
      )}
    </ul>
  );
}

interface OtherLinesProps {
  mentions: Mention[];
  pages: string[];
  onShowInText: (source: Source) => void;
}

function OtherLines({ mentions, pages, onShowInText }: OtherLinesProps) {
  return (
    <details className="mentions">
      <summary>
        {mentions.length === 1
          ? 'Read the other line about this'
          : `Read the ${mentions.length} other lines about this`}
      </summary>
      <ul>
        {mentions.map((mention) => (
          <li key={`${mention.page}-${mention.start}`}>
            <q>{textOf(pages, mention)}</q>
            <Button
              type="link"
              size="small"
              disabled={false}
              onClick={() => {
                onShowInText(mention);
              }}
            >
              Show on page {mention.page}
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
