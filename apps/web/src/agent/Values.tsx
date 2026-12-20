import type { ReadPolicy, Source } from '@parity/contracts';
import { itemIds, type ItemId, type Value } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Item } from './Item';
import type { Shown } from './PolicyText';
import { groupText, hasCoverage } from './wording';
import { alsoOnLine, groupsOf } from './written-same';

/** What became of the last change of each item from this page. */
export type Saves = Partial<
  Record<
    ItemId,
    | { state: 'sending' }
    /** It can be stored although no reply came. */
    | { state: 'saved'; wasLost?: true }
    | { state: 'failed'; message: string }
  >
>;

interface Props {
  policy: ReadPolicy;
  /** What is marked in the text. */
  shown: Shown | null;
  /** Changes whenever the page goes to another item by itself. */
  step: object | null;
  saves: Saves;
  onByHand: () => void;
  onLook: (itemId: ItemId) => void;
  onShowInText: (itemId: ItemId, source: Source) => void;
  onConfirm: (itemId: ItemId, value: Value) => void;
}

/** What was read, for the agent to confirm one by one. */
export function Values({
  policy,
  shown,
  step,
  saves,
  onByHand,
  onLook,
  onShowInText,
  onConfirm,
}: Props) {
  const { items, pages, confirmedPolicy } = policy;
  const left = itemIds.filter((itemId) => items[itemId].confirmed === null).length;
  const nothingFound = itemIds.every((itemId) => items[itemId].failure === 'not_found');
  const isPrepared = itemIds.some((itemId) => items[itemId].confirmed?.how === 'prepared');
  const [byHand, setByHand] = useState(false);
  const isMeant = useIsMeant(step);
  const groups = groupsOf(policy);

  if (nothingFound && left === itemIds.length && !byHand) {
    return (
      <section className="nothing" aria-labelledby="nothing">
        <h2 id="nothing" tabIndex={-1} className="section-title">
          This does not look like a policy
        </h2>
        <p>
          The AI found none of the {itemIds.length} items in this file. It may be something else,
          such as a lease, a certificate or an offer.
        </p>
        <p>
          <Link to="/policies/new">Choose another file</Link>
        </p>
        <Button
          onClick={() => {
            setByHand(true);
            onByHand();
          }}
        >
          Enter the values by hand
        </Button>
      </section>
    );
  }

  return (
    <>
      <div className="check-head">
        <div className="progress">
          <p role="status">
            <strong>{itemIds.length - left}</strong> of {itemIds.length} values confirmed
          </p>
          <progress max={itemIds.length} value={itemIds.length - left} aria-hidden />
        </div>

        {confirmedPolicy && (
          <section className="done" aria-labelledby="done">
            <h2 id="done" tabIndex={-1} className="section-title">
              <StatusLabel tone="good">Policy confirmed</StatusLabel>
            </h2>
            <p>
              {isPrepared
                ? 'You skipped this step, so the demo confirmed the values for you.'
                : 'Only these confirmed values count as the current policy.'}{' '}
              {policy.sent === null && 'You can still change each one.'} Next, answer one form for
              all carriers.
            </p>
            <p>
              <Link to={`/policies/${policy.id}/questions`} className="cta">
                Answer the questions
              </Link>
            </p>
          </section>
        )}

        <div>
          <h2 id="values" className="section-title">
            Check each value
          </h2>
          <p className="section-note">
            The AI suggests these values. Compare each one with the policy’s words beside it. Press
            those words to read what stands around them.
          </p>
        </div>
      </div>
      {(['closer', 'same'] as const)
        .filter((group) => groups[group].length > 0)
        .map((group) => {
          const ids = groups[group];
          const done = ids.filter((itemId) => items[itemId].confirmed).length;
          return (
            <section key={group} className="group" aria-labelledby={`group-${group}`}>
              <div className="group-head">
                <h3 id={`group-${group}`}>{groupText[group].title}</h3>
                <p>
                  {done} of {ids.length} confirmed
                </p>
              </div>
              <p className="section-note">
                {groupText[group].text}
                {group === 'same' && ids.some((id) => hasNotes(items[id])) && groupText.same.notes}
              </p>
              <ul
                className={group === 'closer' ? 'cards' : 'items'}
                aria-labelledby={`group-${group}`}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  const itemId = ids.find(
                    (id) => id === (event.target as Element).closest('li.item')?.id,
                  );
                  const isElsewhere = itemId && shown?.itemId !== itemId;
                  // A key that is held down repeats itself, and would confirm one item after the other.
                  // The mouse can have marked another item, and then this one is not in view.
                  if (event.repeat || isElsewhere) event.preventDefault();
                  if (isElsewhere) onLook(itemId);
                }}
              >
                {ids.map((itemId) => {
                  const save = saves[itemId];
                  return (
                    <Item
                      key={itemId}
                      itemId={itemId}
                      item={items[itemId]}
                      pages={pages}
                      hasCoverage={hasCoverage(
                        itemId,
                        (id) => items[id].confirmed?.value ?? items[id].value,
                      )}
                      isMarked={shown?.itemId === itemId}
                      saving={save?.state === 'sending'}
                      isSaved={save?.state === 'saved'}
                      wasLost={save?.state === 'saved' && save.wasLost === true}
                      error={save?.state === 'failed' ? save.message : undefined}
                      onLook={() => {
                        onLook(itemId);
                      }}
                      onShowInText={(source) => {
                        onShowInText(itemId, source);
                      }}
                      onConfirm={(value) => {
                        if (isMeant(itemId)) onConfirm(itemId, value);
                      }}
                    />
                  );
                })}
              </ul>
            </section>
          );
        })}
    </>
  );
}

/** The second press of a double click or a double Enter comes sooner than this. */
const DOUBLE_PRESS_MS = 400;
/** Nobody can see where the page went and react to it sooner than this. */
const UNSEEN_MS = 200;

/**
 * Whether a press is for the item it meets. After a confirmation the focus goes to the next item, so the
 * rest of a double press, or an impatient one while saving takes long, would confirm that one unseen.
 */
function useIsMeant(step: object | null) {
  const last = useRef<{ itemId: ItemId; at: number }>(null);
  const wentAt = useRef(0);
  useEffect(() => {
    wentAt.current = performance.now();
  }, [step]);
  return (itemId: ItemId) => {
    const now = performance.now();
    const { current } = last;
    // After a failed save, the same item can be confirmed again at once.
    const isNext = current !== null && current.itemId !== itemId && wentAt.current > current.at;
    if (isNext && (now - current.at < DOUBLE_PRESS_MS || now - wentAt.current < UNSEEN_MS)) {
      return false;
    }
    last.current = { itemId, at: now };
    return true;
  };
}

const hasNotes = ({ extra, mentions }: ReadPolicy['items'][ItemId]) =>
  alsoOnLine(extra).length > 0 || mentions.length > 0;
