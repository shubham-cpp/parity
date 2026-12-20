import type { Confirmed, PolicyItems, Source } from '@parity/contracts';
import { labelOf, type ItemId, type Value } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { useEffect, useRef, useState } from 'react';
import { ItemAnswer } from './ItemAnswer';
import { ItemContext } from './ItemContext';
import { describe, failureText } from './wording';
import { quoteOf, standsIn } from './written-same';

export interface ItemProps {
  itemId: ItemId;
  item: PolicyItems[ItemId];
  pages: string[];
  /** Whether this is a term of a coverage that the policy has. */
  hasCoverage: boolean;
  /** Whether its source is marked in the text. */
  isMarked: boolean;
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
  const about = `${itemId}-about`;

  const pointing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopPointing = () => {
    clearTimeout(pointing.current);
    pointing.current = undefined;
  };
  useEffect(() => stopPointing, []);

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
        if (pointerType !== 'mouse' || isMarked) return;
        pointing.current ??= setTimeout(() => {
          pointing.current = undefined;
          onLook();
        }, POINT_MS);
      }}
      onPointerLeave={stopPointing}
    >
      <h4 id={`${itemId}-label`} className="item-label">
        {labelOf(itemId)}
      </h4>
      <div id={about} className="item-about">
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
                <span>{quote ? <mark>{quote}</mark> : 'No words found'}</span>
              </button>
            </dd>
          </div>
          <div className="item-value">
            <dt>{confirmed ? 'Value' : 'Parity'}</dt>
            <dd>{describe(itemId, confirmed?.value ?? value)}</dd>
          </div>
        </dl>
        <Warnings {...props} />
      </div>
      <div id={`${itemId}-context`} hidden={!isOpen} className="item-context">
        {isOpen && <ItemContext {...props} />}
      </div>
      <div className="item-answer">
        {confirmed && (
          <p className="item-status">
            <strong aria-hidden>{describe(itemId, confirmed.value)}</strong> {status(confirmed)}
          </p>
        )}
        <ItemAnswer {...props} about={about} />
      </div>
    </li>
  );
}

const howText: Record<Confirmed['how'], string> = {
  accepted: 'Confirmed',
  corrected: 'Corrected',
  prepared: 'Prepared for the demo',
};

function status({ value, how }: Confirmed) {
  return value.status === 'unknown' ? (
    <StatusLabel tone="unknown">Left unknown</StatusLabel>
  ) : (
    <StatusLabel tone="good">{howText[how]}</StatusLabel>
  );
}

/** What to look at before confirming. Having none is not a sign that all is well. */
function Warnings({ itemId, item, pages }: ItemProps) {
  const { value, failure, claimed, extra, named, mentions, confirmed } = item;
  const quote = quoteOf(item, pages);
  const changes = mentions.filter(({ mayChange }) => mayChange);
  const [first] = changes;
  const isConverted =
    quote !== null && value.status === 'stated' && !standsIn(quote, itemId, value);
  const notes = [
    claimed && (
      <>
        Value that was refused: <strong>{describe(itemId, claimed)}</strong>
      </>
    ),
    isConverted && 'The policy writes this differently. Check that it means the same.',
    !named && 'The marked line does not name this item.',
    extra.length > 0 && `Also on this line: ${extra.join(', ')}`,
    first && (
      <>
        <strong>May change this, page {first.page}:</strong> “{quoteOf({ source: first }, pages)}”
      </>
    ),
    changes.length === 2 && '1 more line may change this',
    changes.length > 2 && `${changes.length - 1} more lines may change this`,
  ].filter(Boolean);
  return (
    <>
      {failure && !confirmed && <p className="item-failure">{failureText[failure]}</p>}
      {value.status === 'not_included' && !confirmed && (
        <p>Choose the answer yourself: if “Not covered” is wrong, a loss stays hidden.</p>
      )}
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((note, index) => (
            <li key={index}>{note}</li>
          ))}
        </ul>
      )}
    </>
  );
}
