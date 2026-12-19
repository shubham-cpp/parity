import { catalogue, hasText, type ItemId } from '@parity/coverage';
import { Button, Input } from 'antd';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';

interface Props {
  itemId: ItemId;
  title: string;
  /** The reason from before, when a changed value opened the item again. */
  initial: string;
  saving: boolean;
  onSubmit: (reason: string) => Promise<boolean>;
}

const MAX_LENGTH = 500;

/** Asks for the reason that the client will read before accepting a loss. */
export function AcceptForm({ itemId, title, initial, saving, onSubmit }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState(initial);
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closed = useRef(false);
  const isMissing = tried && !hasText(reason);

  // The focus follows the agent into the form, and back to the button after Cancel.
  useEffect(() => {
    if (isOpen) form.current?.querySelector('textarea')?.focus();
    else if (closed.current) opener.current?.focus();
    closed.current = isOpen;
  }, [isOpen]);

  if (!isOpen) {
    return (
      <div className="resolve-part">
        <h4>{title}</h4>
        <Button
          ref={opener}
          aria-label={`Ask the client to accept this: ${catalogue[itemId].label}`}
          onClick={() => {
            setIsOpen(true);
          }}
        >
          Ask the client to accept this
        </Button>
      </div>
    );
  }

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    setTried(true);
    if (hasText(reason)) void onSubmit(reason);
    else form.current?.querySelector('textarea')?.focus();
  }

  return (
    <form ref={form} className="resolve-part accept" onSubmit={submit}>
      <label htmlFor={`${itemId}-reason`}>Why is this acceptable for the client?</label>
      <Input.TextArea
        id={`${itemId}-reason`}
        value={reason}
        maxLength={MAX_LENGTH}
        rows={3}
        status={isMissing ? 'error' : ''}
        aria-invalid={isMissing ? true : undefined}
        aria-describedby={`${itemId}-reason-help${isMissing ? ` ${itemId}-reason-error` : ''}`}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      {isMissing && (
        <p id={`${itemId}-reason-error`} className="field-error">
          Enter a reason.
        </p>
      )}
      <p id={`${itemId}-reason-help`} className="section-note">
        The client reads this before signing.
      </p>
      <div className="item-actions">
        <Button type="primary" htmlType="submit" loading={saving}>
          Ask the client to accept
        </Button>
        <Button
          onClick={() => {
            setIsOpen(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
