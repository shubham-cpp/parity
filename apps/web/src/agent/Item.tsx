import type { Confirmed, Mention, PolicyItems, Source } from '@parity/contracts';
import { labelOf } from '@parity/coverage';
import type { ItemId, Value } from '@parity/coverage';
import { Icon, StatusLabel } from '@parity/ui';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from './controls';
import { ItemAnswer } from './ItemAnswer';
import { ItemContext } from './ItemContext';
import { describe, failureText, listOf } from './wording';
import { alsoOnLine, findingsOf, quoteOf } from './written-same';
import type { Reason } from './written-same';

export interface ItemProps {
  itemId: ItemId;
  item: PolicyItems[ItemId];
  pages: string[];
  /** Whether this is a term of a coverage that the policy has. */
  hasCoverage: boolean;
  /** Whether its source is marked in the text. */
  isMarked: boolean;
  /** The next one to confirm, so its button stands out. */
  isMain: boolean;
  saving: boolean;
  error: string | undefined;
  /** The last change from this page is stored. */
  isSaved: boolean;
  /** No reply came to it. */
  wasLost: boolean;
  /** The agent looks at this item. */
  onLook: () => void;
  onShowInText: (source: Source) => void;
  onConfirm: (value: Value) => void;
}

/** Long enough that passing over an item on the way to another one marks nothing. */
const POINT_MS = 150;

/** One value beside the policy's own words. Everything that speaks against it is always visible. */
export function Item(props: ItemProps) {
  const { itemId, item, pages, isMarked, onLook } = props;
  const { value, confirmed } = item;
  const [isOpen, setIsOpen] = useState(false);
  const quote = quoteOf(item, pages);
  const [reason] = findingsOf(itemId, item, pages).reasons;
  const why = `${itemId}-why`;

  const pointing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopPointing = () => {
    clearTimeout(pointing.current);
    pointing.current = undefined;
  };
  useEffect(
    () => () => {
      clearTimeout(pointing.current);
    },
    [],
  );

  return (
    <li
      id={itemId}
      className={['item', isMarked && 'item-marked', confirmed && 'item-confirmed']
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={`${itemId}-label`}
      onFocus={onLook}
      onClick={onLook} // not every browser moves the focus to a button that is pressed
      onPointerDown={stopPointing}
      // Not on entering: the page can also move under a mouse that rests, after a confirmation.
      onPointerMove={({ pointerType }) => {
        if (pointerType !== 'mouse' || isMarked || pointing.current) return;
        pointing.current = setTimeout(() => {
          pointing.current = undefined;
          // The item with the keyboard's focus is the one that Enter confirms, so it keeps the mark.
          if (!document.querySelector('.item :focus-visible')) onLook();
        }, POINT_MS);
      }}
      onPointerLeave={stopPointing}
    >
      <div className="item-head">
        <h3 id={`${itemId}-label`} className="item-label">
          {labelOf(itemId)}
        </h3>
        {reason && (
          <span id={why}>
            <StatusLabel tone={confirmed ? 'plain' : 'unsure'}>{reasonText[reason]}</StatusLabel>
          </span>
        )}
      </div>
      <div className="item-about">
        <dl className="item-pair">
          <div>
            <dt>Policy</dt>
            <dd>
              <button
                type="button"
                id={`${itemId}-words`}
                className="item-words"
                aria-expanded={isOpen}
                aria-controls={`${itemId}-context`}
                onClick={() => {
                  setIsOpen(!isOpen);
                }}
              >
                <span>
                  {quote ? <mark>{quote}</mark> : 'No words found'}
                  <Icon name="right" />
                </span>
              </button>
              <div id={`${itemId}-context`} hidden={!isOpen} className="item-context">
                {isOpen && <ItemContext {...props} />}
              </div>
            </dd>
          </div>
          <div className="item-value">
            <dt>{confirmed ? 'Value' : 'Parity'}</dt>
            <dd>{describe(itemId, confirmed?.value ?? value)}</dd>
          </div>
        </dl>
        <Notes {...props} />
      </div>
      <div className="item-answer">
        {confirmed && (
          <p className="item-status">
            <strong aria-hidden>{describe(itemId, confirmed.value)}</strong> {status(confirmed)}
          </p>
        )}
        <ItemAnswer
          {...props}
          about={`${itemId}-words ${reason ? `${why} ` : ''}${itemId}-notes`}
        />
      </div>
    </li>
  );
}

/** The first thing to look at, in a few words. The notes say more about it. */
const reasonText: Record<Reason, string> = {
  no_value: 'No value found',
  not_covered: 'Read as not covered',
  no_words: 'Words missing',
  not_named: 'Not named there',
  other_words: 'Written differently',
  turned: 'Read the whole line',
  other_amount: 'Two amounts',
  other_line: 'Another line',
};

const howText: Record<Confirmed['how'], string> = {
  accepted: 'Confirmed',
  corrected: 'Corrected',
  prepared: 'Prepared for the demo',
};

function status({ value, how }: Confirmed) {
  return value.status === 'unknown' ? (
    <StatusLabel tone="unsure">Left unknown</StatusLabel>
  ) : (
    <StatusLabel tone="good">{howText[how]}</StatusLabel>
  );
}

/**
 * Why to look closer, also after it is confirmed, and what else the policy says about the item.
 * Having no notes is not a sign that all is well.
 */
function Notes({ itemId, item, pages, onShowInText }: ItemProps) {
  const { failure, claimed, extra, mentions, confirmed } = item;
  const { reasons, turnedBy } = findingsOf(itemId, item, pages);
  const has = (reason: (typeof reasons)[number]) => reasons.includes(reason);
  const changes = mentions.filter(({ mayChange }) => mayChange);
  const [first] = changes;
  const onLine = alsoOnLine(extra);
  const isOpen = !confirmed;
  // Each note has its own key, because the list leaves out those that do not apply.
  const notes = (
    [
      [
        'refused',
        claimed && (
          <>
            Value that was refused: <strong>{describe(itemId, claimed)}</strong>
          </>
        ),
      ],
      ['no_words', has('no_words') && 'The words that this value came from are missing.'],
      ['other_words', has('other_words') && 'Check that it means the same.'],
      ['not_named', has('not_named') && 'The marked line does not name this item.'],
      ['turned', has('turned') && `Its line says “${turnedBy ?? ''}”, so read all of it.`],
      ['other_amount', has('other_amount') && 'Its line also states another amount.'],
      ['on_line', onLine.length > 0 && `Also on this line: ${onLine.join(', ')}`],
      [
        'may_change',
        first && (
          <span className="may-change">
            <strong>May change this:</strong> <q>{quoteOf({ source: first }, pages)}</q>
            <Button
              variant="link"
              size="small"
              disabled={false} // also while everything else is locked
              onClick={() => {
                onShowInText(first);
              }}
            >
              Show on page {first.page}
            </Button>
          </span>
        ),
      ],
      ['one_more', changes.length === 2 && '1 more line may change this'],
      ['more', changes.length > 2 && `${changes.length - 1} more lines may change this`],
      ['elsewhere', mentions.length > changes.length && `More about this on ${pagesOf(mentions)}`],
    ] satisfies [string, ReactNode][]
  ).filter(([, note]) => Boolean(note));
  return (
    <div id={`${itemId}-notes`} className="item-notes">
      {has('no_value') && (
        <p className="item-failure">
          {failureText[failure ?? 'not_found'].reason}
          {isOpen && ` ${failureText[failure ?? 'not_found'].todo}`}
        </p>
      )}
      {has('not_covered') && (
        <p>
          The AI read that this is not covered.
          {isOpen && ' Choose the answer yourself: if that is wrong, a loss stays hidden.'}
        </p>
      )}
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map(([key, note]) => (
            <li key={key}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function pagesOf(mentions: Mention[]): string {
  const pages = [...new Set(mentions.flatMap(({ page, mayChange }) => (mayChange ? [] : [page])))];
  return `${pages.length === 1 ? 'page' : 'pages'} ${listOf(pages.toSorted((a, b) => a - b).map(String))}`;
}
