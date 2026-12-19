import { reasonLength, type ReviewItem } from '@parity/contracts';
import { hasText, labelOf } from '@parity/coverage';
import { Button, Input } from 'antd';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { changeText, materialityText, plural } from './wording';

interface Props {
  item: ReviewItem;
  title: string;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  saving: boolean;
  /** Whether another decision is being saved. */
  disabled: boolean;
  onSubmit: (reason: string) => void;
}

/** Asks for the reason that the client will read before accepting a loss. */
export function AcceptForm(props: Props) {
  const { item, title, isOpen, onOpenChange, saving, disabled, onSubmit } = props;
  const label = labelOf(item.finding.itemId);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // The focus goes back to the button after Cancel.
  useEffect(() => {
    if (!isOpen && wasOpen.current) opener.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  if (isOpen) {
    return (
      <Reason
        item={item}
        saving={saving}
        disabled={disabled}
        onSubmit={onSubmit}
        onCancel={() => {
          onOpenChange(false);
        }}
      />
    );
  }
  return (
    <div className="resolve-part">
      <h4>{title}</h4>
      <Button
        ref={opener}
        aria-label={`Ask the client to accept this: ${label}`}
        onClick={() => {
          onOpenChange(true);
        }}
      >
        Ask the client to accept this
      </Button>
    </div>
  );
}

type ReasonProps = Pick<Props, 'item' | 'saving' | 'disabled' | 'onSubmit'> & {
  onCancel: () => void;
};

function Reason({ item, saving, disabled, onSubmit, onCancel }: ReasonProps) {
  const { itemId } = item.finding;
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  /** What the reason is being written about. The page can load something newer meanwhile. */
  const [about, setAbout] = useState(item);
  const before = factsOf(about).filter((fact) => !factsOf(item).includes(fact));
  const now = factsOf(item).filter((fact) => !factsOf(about).includes(fact));
  const isOutdated =
    !saving && before.length + now.length > 0 && item.acceptedBecause !== reason.trim();
  const form = useRef<HTMLFormElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const error = tried ? problemOf(reason) : undefined;

  const focusText = () => form.current?.querySelector('textarea')?.focus();
  useEffect(() => {
    focusText();
  }, []);
  // The button that had the focus goes away.
  useEffect(() => {
    if (isOutdated && document.activeElement === document.body) next.current?.focus();
  }, [isOutdated]);

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    setTried(true);
    if (problemOf(reason) || isOutdated) focusText();
    else if (!disabled) onSubmit(reason);
  }

  return (
    <form ref={form} className="resolve-part accept" onSubmit={submit}>
      <label htmlFor={`${itemId}-reason`}>Why is this acceptable for the client?</label>
      <Input.TextArea
        id={`${itemId}-reason`}
        value={reason}
        maxLength={reasonLength.max}
        rows={3}
        status={error ? 'error' : ''}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${itemId}-reason-help${error ? ` ${itemId}-reason-error` : ''}`}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      {error && (
        <p id={`${itemId}-reason-error`} className="field-error">
          {error}
        </p>
      )}
      <p id={`${itemId}-reason-help`} className="section-note">
        The client reads this before signing.
      </p>
      <div role="alert">
        {isOutdated && (
          <div className="accept-outdated">
            <p>
              <strong>This changed while you were writing.</strong> Your reason is kept, but not
              saved.
            </p>
            {before.length > 0 && <p>Before: {before.join(' ')}</p>}
            <p>Now: {now.join(' ')}</p>
          </div>
        )}
      </div>
      <div className="item-actions">
        {/* Without the keys, React turns the first button into the second during the click on it, and the
            browser then submits the form at once. */}
        {isOutdated ? (
          <Button
            key="use"
            ref={next}
            onClick={() => {
              setAbout(item);
              focusText();
            }}
          >
            Use my reason for this
          </Button>
        ) : (
          <Button
            key="submit"
            type="primary"
            htmlType="submit"
            loading={saving}
            disabled={disabled}
          >
            Ask the client to accept
          </Button>
        )}
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function problemOf(reason: string): string | undefined {
  if (!hasText(reason)) return 'Enter a reason.';
  const missing = reasonLength.min - reason.trim().length;
  return missing > 0
    ? `Say a little more: at least ${plural(missing, 'more character')}.`
    : undefined;
}

/** Everything that the reason is about, in sentences. */
function factsOf({ finding, acceptedBecause }: ReviewItem): string[] {
  const { itemId, current, quote, materiality, reason } = finding;
  return [
    `${changeText(itemId, current, quote)}.`,
    `${materialityText[materiality]}.`,
    reason,
    acceptedBecause ? `Accepted with the reason “${acceptedBecause}”.` : 'Not accepted yet.',
  ];
}
