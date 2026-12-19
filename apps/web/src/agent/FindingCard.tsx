import type { ReviewItem } from '@parity/contracts';
import { canBeAccepted, labelOf } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { Button } from 'antd';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Decision } from '../api';
import { AcceptForm } from './AcceptForm';
import { ItemForm } from './ItemForm';
import {
  currentText,
  describe,
  dollars,
  listOf,
  materialityText,
  quoteText,
  restoreText,
  resultLabel,
  resultText,
} from './wording';

interface Props {
  item: ReviewItem;
  policyId: string;
  carrierName: string;
  isOpen: boolean;
  /** Whether this is a term of a coverage that the quote has. */
  hasCoverage: boolean;
  /** The decision that is being saved now, about any item. */
  pending: Decision | undefined;
  /** An offer is out, so nothing can be decided. */
  isLocked: boolean;
  /** Why the last decision about this item was not saved. */
  error: string | undefined;
  /** Resolves to whether it was saved. */
  onDecide: (decision: Decision) => Promise<boolean>;
}

/** One difference: both values, why it matters, and what the agent can do about it. */
export function FindingCard(props: Props) {
  const { item, policyId, carrierName, isOpen, pending, error, onDecide } = props;
  const { finding, isSupplied, restore } = item;
  const { itemId, result, materiality, reason, current, quote } = finding;
  // Stays open when the item was decided in another window, so that no typed reason is lost.
  const [isWriting, setIsWriting] = useState(false);
  const mayAccept = canBeAccepted(finding);
  const isSilent = result === 'unclear' && current.status === 'unknown';

  return (
    <li id={itemId} className={isOpen ? 'finding finding-open' : 'finding'}>
      <div className="finding-head">
        <h3 tabIndex={-1}>{labelOf(itemId)}</h3>
        <StatusLabel tone={resultText[result].tone}>{resultLabel(itemId, result)}</StatusLabel>
        <span className={`matters matters-${materiality}`}>{materialityText[materiality]}</span>
      </div>

      <dl className="values">
        <div>
          <dt>Today</dt>
          <dd>{currentText(itemId, current)}</dd>
        </div>
        <div className={`values-quote values-${result}`}>
          <dt>{carrierName}</dt>
          <dd>
            {quoteText(itemId, quote)}
            {isSupplied && <small>Supplied by you</small>}
          </dd>
        </div>
      </dl>
      <p className="finding-reason">{reason}</p>

      {item.canSupply && <Supply {...props} />}
      {mayAccept && !isOpen && <Accepted {...props} />}
      {(isSilent || (mayAccept && (isOpen || isWriting))) && (
        <div className="resolve">
          {isOpen && <Restore {...props} />}
          {isSilent && isOpen && (
            <p>
              The current policy does not say what the client has, so nobody can tell whether this
              is better or worse. If the insurer tells you the value,{' '}
              <Link to={`/policies/${policyId}#${itemId}`}>enter it on the policy</Link>.
              {mayAccept && ' If not, the client can accept the quote as it is, in writing.'}
            </p>
          )}
          {mayAccept && (isOpen || isWriting) && (
            <AcceptForm
              item={item}
              title={acceptTitle(finding, restore?.offered ?? false)}
              isOpen={isWriting}
              onOpenChange={setIsWriting}
              saving={isSaving(pending, 'acceptances', itemId)}
              disabled={isOff(props, 'acceptances', itemId)}
              onSubmit={(reason) => {
                void onDecide({ kind: 'acceptances', id: itemId, body: { reason } }).then(
                  (saved) => {
                    if (saved) setIsWriting(false);
                  },
                );
              }}
            />
          )}
        </div>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function acceptTitle({ result }: ReviewItem['finding'], canRestore: boolean): string {
  const title = result === 'lost' ? 'Go without it' : 'Keep it as quoted';
  return canRestore ? `Or ${title.toLowerCase()}` : title;
}

/** How to bring the coverage back, or why this carrier does not offer that. */
function Restore(props: Props) {
  const { item, policyId, pending, onDecide } = props;
  const { finding, restore } = item;
  if (!restore) return null;
  if (!restore.offered) {
    return (
      <p>
        {restore.reason}
        {restore.question && (
          <>
            {' '}
            <Link to={`/policies/${policyId}/questions#${restore.question}`}>
              Change the answer
            </Link>
          </>
        )}
      </p>
    );
  }
  return (
    <div className="resolve-part">
      <h4>Restore it</h4>
      <ul className="restore">
        {restore.options.map((option) => (
          <li key={option.endorsementId}>
            <div>
              <strong>{option.label}</strong>
              <p>
                {priceChange(option.changeCents)} a year, so {dollars(option.premiumCents)} in all.{' '}
                {restoreText(finding.itemId, option.matchesCurrent)}
              </p>
              {option.makesWorse.length > 0 && (
                <p className="restore-worse">
                  Makes worse: {listOf(option.makesWorse.map(labelOf))}
                </p>
              )}
            </div>
            <Button
              aria-label={`Add: ${option.label}`}
              loading={isSaving(pending, 'endorsements', option.endorsementId)}
              disabled={isOff(props, 'endorsements', option.endorsementId)}
              onClick={() => {
                void onDecide({ kind: 'endorsements', id: option.endorsementId });
              }}
            >
              Add
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Accepted(props: Props) {
  const { item, pending, onDecide } = props;
  const { finding, acceptedBecause } = item;
  const id = finding.itemId;
  return (
    <div className="decided">
      <p>
        <strong>The client will be asked to accept this.</strong> Your reason: “{acceptedBecause}”
      </p>
      <Button
        aria-label={`Withdraw: ${labelOf(id)}`}
        loading={isSaving(pending, 'acceptances', id)}
        disabled={isOff(props, 'acceptances', id)}
        onClick={() => {
          void onDecide({ kind: 'acceptances', id, undo: true });
        }}
      >
        Withdraw
      </Button>
    </div>
  );
}

/** For a value that the carrier left out of its quote. */
function Supply(props: Props) {
  const { item, carrierName, hasCoverage, pending, onDecide } = props;
  const { finding, isSupplied, suppliedBefore } = item;
  const id = finding.itemId;
  const [changing, setChanging] = useState(false);
  // The form then stays, also when the value arrives from another window.
  const [touched, setTouched] = useState(false);
  const saving = isSaving(pending, 'supplied', id);
  const disabled = isOff(props, 'supplied', id);

  if (isSupplied && !changing && !touched) {
    return (
      <div className="decided">
        <p>{carrierName}’s quote does not state this. You entered it.</p>
        <div className="item-actions">
          <Button
            aria-label={`Change: ${labelOf(id)}`}
            disabled={disabled}
            onClick={() => {
              setChanging(true);
            }}
          >
            Change
          </Button>
          <Button
            aria-label={`Remove value: ${labelOf(id)}`}
            loading={saving}
            disabled={disabled}
            onClick={() => {
              void onDecide({ kind: 'supplied', id, undo: true });
            }}
          >
            Remove
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div
      className="resolve supply"
      onChange={() => {
        setTouched(true);
      }}
    >
      {suppliedBefore ? (
        <p>
          <strong>You entered {describe(id, suppliedBefore)} for other answers.</strong> The quote
          has changed since. Ask {carrierName} whether this still holds, then save it again.
        </p>
      ) : (
        <p>
          {carrierName}’s quote does not state this. Ask {carrierName}, then enter what they say. It
          will be shown as supplied by you.
        </p>
      )}
      <ItemForm
        itemId={id}
        initial={isSupplied ? finding.quote : suppliedBefore}
        canBeAbsent={!hasCoverage}
        autoFocus={changing}
        saving={saving}
        disabled={disabled}
        error={undefined}
        question={`What does ${carrierName} say?`}
        unknownLabel={null}
        submitLabel="Save this value"
        onConfirm={(value) => {
          void onDecide({ kind: 'supplied', id, body: value }).then((saved) => {
            if (!saved) return;
            setChanging(false);
            setTouched(false);
          });
        }}
      />
    </div>
  );
}

const isSaving = (pending: Decision | undefined, kind: Decision['kind'], id: string) =>
  pending?.kind === kind && pending.id === id;

/** Each decision is made about what the page shows, so there is one at a time. */
/** Off while another decision is being saved, and while an offer is out. */
const isOff = ({ pending, isLocked }: Props, kind: Decision['kind'], id: string) =>
  isLocked || (pending !== undefined && !isSaving(pending, kind, id));

const priceChange = (cents: number) =>
  cents < 0 ? `${dollars(-cents)} less` : `${dollars(cents)} more`;
