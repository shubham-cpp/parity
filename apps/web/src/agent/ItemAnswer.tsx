import { labelOf } from '@parity/coverage';
import { Icon } from '@parity/ui';
import { useEffect, useRef, useState } from 'react';
import type { FocusEvent } from 'react';

import { Button } from './controls';
import type { ItemProps } from './Item';
import { ItemForm } from './ItemForm';
import { showWhole } from './showWhole';
import { describe } from './wording';

/** Confirms the value of one item as it was read, or another one. */
export function ItemAnswer(props: ItemProps & { about: string }) {
  const { itemId, item, hasCoverage, isMain, saving, error, isSaved, wasLost } = props;
  const { about, onConfirm } = props;
  const { value, confirmed } = item;

  // Enter can only accept a value that stands in the policy. To call something unknown or not covered,
  // the agent has to choose that, because a wrong "Not covered" would hide a loss.
  const mustChoose = value.status !== 'stated' && !confirmed;
  const [correcting, setCorrecting] = useState(false);
  /**
   * Once the agent is at work here, the form stays when the page loads what another window
   * confirmed.
   */
  const [begun, setBegun] = useState<{ mustChoose: boolean; confirmed: typeof confirmed }>();
  const begin = () => {
    if (!begun) setBegun({ mustChoose, confirmed });
  };

  // What was saved starts afresh, without the form it came from.
  const [sawSaved, setSawSaved] = useState(isSaved);
  if (isSaved !== sawSaved) {
    setSawSaved(isSaved);
    if (isSaved) {
      setCorrecting(false);
      setBegun(undefined);
    }
  }
  const isChangedElsewhere =
    !saving && begun && JSON.stringify(confirmed) !== JSON.stringify(begun.confirmed) && confirmed;

  // The button that had the focus can be gone once the page shows what is stored.
  const hasNews = Boolean(error) || wasLost || Boolean(isChangedElsewhere);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasNews || document.activeElement !== document.body) return;
    ref.current?.querySelector<HTMLElement>('[data-first], input:checked, input')?.focus();
  }, [hasNews, isSaved]);

  const wasCancelled = useRef(false);
  useEffect(() => {
    if (correcting || !wasCancelled.current) return;
    wasCancelled.current = false;
    ref.current?.querySelector<HTMLElement>('.item-change')?.focus();
  }, [correcting]);

  const ofItem = (
    <>
      {' '}
      <span className="visually-hidden">for {labelOf(itemId)}</span>
    </>
  );

  return (
    <div ref={ref} className="actions" onFocus={begin} onChange={begin}>
      {isChangedElsewhere && (
        <p className="item-failure" role="status">
          This is now {describe(itemId, confirmed.value)}. It was changed in another window.
        </p>
      )}
      {wasLost && confirmed && (
        <p role="alert">
          The connection was lost for a moment, but{' '}
          <strong>{describe(itemId, confirmed.value)}</strong> was saved.
        </p>
      )}
      {(begun ?? { mustChoose }).mustChoose || correcting ? (
        <ItemForm
          itemId={itemId}
          canBeAbsent={!hasCoverage}
          initial={confirmed?.value ?? (mustChoose ? null : value)}
          autoFocus={correcting}
          saving={saving}
          error={error}
          question={
            <>
              <span className="visually-hidden">{labelOf(itemId)}: </span>
              What does the policy say?
            </>
          }
          submitLabel={<>Confirm{ofItem}</>}
          isMain={isMain}
          cancelLabel={
            <span>
              {confirmed?.value.status === 'stated'
                ? `Keep ${describe(itemId, confirmed.value)}`
                : 'Cancel'}
              {ofItem}
            </span>
          }
          onConfirm={onConfirm}
          onCancel={
            correcting
              ? () => {
                  wasCancelled.current = true;
                  setCorrecting(false);
                  setBegun(undefined);
                }
              : undefined
          }
        />
      ) : (
        <>
          {!confirmed && (
            <Button
              variant={isMain ? 'primary' : 'default'}
              className="item-confirm"
              data-first
              aria-describedby={about}
              loading={saving}
              onFocus={showItem}
              onClick={() => {
                onConfirm(value);
              }}
            >
              <span>
                <span>
                  <span className="item-verb">Confirm</span> {describe(itemId, value)}
                  {ofItem}
                </span>
                <Icon name="ok" />
              </span>
            </Button>
          )}
          <Button
            variant="link"
            className="item-change"
            data-first={confirmed ? true : undefined}
            onClick={() => {
              setCorrecting(true);
            }}
          >
            <span>Change{ofItem}</span>
          </Button>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** Reaching the button with Tab can leave the policy's words above the screen. */
function showItem({ currentTarget }: FocusEvent<HTMLElement>) {
  const item = currentTarget.closest<HTMLElement>('.item');
  if (item && currentTarget.matches(':focus-visible')) showWhole(item);
}
