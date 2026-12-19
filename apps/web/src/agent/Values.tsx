import type { ReadPolicy, Source } from '@parity/contracts';
import { itemIds, type ItemId, type Value } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { Button } from 'antd';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { ItemRow } from './ItemRow';
import { hasCoverage } from './wording';

interface Props {
  policy: ReadPolicy;
  openId: ItemId | null;
  saving: boolean;
  failed: { itemId: ItemId; message: string } | undefined;
  /** The item whose value is stored although no reply came. */
  savedAnyway: ItemId | undefined;
  onByHand: () => void;
  onToggle: (itemId: ItemId) => void;
  onShowInText: (source: Source) => void;
  onConfirm: (itemId: ItemId, value: Value) => void;
}

/** What was read, for the agent to confirm one by one. */
export function Values({
  policy,
  openId,
  saving,
  failed,
  savedAnyway,
  onByHand,
  onToggle,
  ...props
}: Props) {
  const { items, pages, confirmedPolicy } = policy;
  const left = itemIds.filter((itemId) => items[itemId].confirmed === null).length;
  const nothingFound = itemIds.every((itemId) => items[itemId].failure === 'not_found');
  const isPrepared = itemIds.some((itemId) => items[itemId].confirmed?.how === 'prepared');
  const [byHand, setByHand] = useState(false);
  const isMeant = useIsMeant(openId);

  if (nothingFound && left === itemIds.length && !byHand) {
    return (
      <section className="nothing" aria-labelledby="nothing">
        <h2 id="nothing" className="section-title">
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
            The AI suggests these values. Compare each one with the marked line and what stands
            around it.
          </p>
        </div>
      </div>
      <ul className="items" aria-labelledby="values" onKeyDown={ignoreHeldEnter}>
        {itemIds.map((itemId) => (
          <ItemRow
            key={itemId}
            itemId={itemId}
            item={items[itemId]}
            pages={pages}
            hasCoverage={hasCoverage(itemId, (id) => items[id].confirmed?.value ?? items[id].value)}
            open={openId === itemId}
            saving={saving}
            wasSaved={savedAnyway === itemId}
            error={failed?.itemId === itemId ? failed.message : undefined}
            onToggle={() => {
              onToggle(itemId);
            }}
            onShowInText={props.onShowInText}
            onConfirm={(value) => {
              if (isMeant(itemId)) props.onConfirm(itemId, value);
            }}
          />
        ))}
      </ul>
    </>
  );
}

/** The second press of a double click or a double Enter comes sooner than this. */
const DOUBLE_PRESS_MS = 400;
/** Nobody can see a new item and react to it sooner than this. */
const UNSEEN_MS = 200;

/**
 * Whether a press is for the item that is open now. The next item opens under the same finger, so the
 * rest of a double press, or an impatient one while saving takes long, would confirm that one unseen.
 */
function useIsMeant(openId: ItemId | null) {
  const last = useRef<{ itemId: ItemId; at: number }>(null);
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = performance.now();
  }, [openId]);
  return (itemId: ItemId) => {
    const now = performance.now();
    const { current } = last;
    // After a failed save, the same item can be confirmed again at once.
    const isNext = current !== null && current.itemId !== itemId;
    if (isNext && (now - current.at < DOUBLE_PRESS_MS || now - openedAt.current < UNSEEN_MS)) {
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
