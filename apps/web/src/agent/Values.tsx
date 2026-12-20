import type { ReadPolicy, Source } from '@parity/contracts';
import { itemIds, type ItemId, type Value } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { Button } from 'antd';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { Item } from './Item';
import type { Shown } from './PolicyText';
import { groupText, hasCoverage } from './wording';
import { groupsOf } from './written-same';

interface Props {
  policy: ReadPolicy;
  /** What is marked in the text. */
  shown: Shown | null;
  /** Changes whenever the page goes to another item by itself. */
  step: object | null;
  savingId: ItemId | undefined;
  failed: { itemId: ItemId; message: string } | undefined;
  /** The item whose last change from this page is stored. */
  savedId: ItemId | undefined;
  /** It is stored although no reply came. */
  wasLost: boolean;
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
  savingId,
  failed,
  savedId,
  wasLost,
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
              <p className="section-note">{groupText[group].text}</p>
              <ul
                className={group === 'closer' ? 'cards' : 'items'}
                aria-labelledby={`group-${group}`}
                aria-busy={savingId !== undefined}
                onKeyDown={ignoreHeldEnter}
              >
                {ids.map((itemId) => (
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
                    saving={savingId === itemId}
                    isSaved={savedId === itemId}
                    wasLost={savedId === itemId && wasLost}
                    error={failed?.itemId === itemId ? failed.message : undefined}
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
                ))}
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
    const isNext = current !== null && current.itemId !== itemId;
    if (isNext && (now - current.at < DOUBLE_PRESS_MS || now - wentAt.current < UNSEEN_MS)) {
      return false;
    }
    last.current = { itemId, at: now };
    return true;
  };
}

/** A key that is held down repeats itself, and would confirm one item after the other. */
function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}
