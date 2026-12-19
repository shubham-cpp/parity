import type { ReviewItem } from '@parity/contracts';
import { catalogue, type ItemId } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { Button } from 'antd';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Decision } from '../api';
import { AcceptForm } from './AcceptForm';
import { ItemForm } from './ItemForm';
import { describe, dollars, listOf, materialityText, resultLabel, resultText } from './wording';

interface Props {
  item: ReviewItem;
  policyId: string;
  carrierName: string;
  isOpen: boolean;
  /** The decision that is being saved now, about any item. */
  pending: Decision | undefined;
  /** Why the last decision about this item was not saved. */
  error: string | undefined;
  /** Resolves to whether it was saved. */
  onDecide: (decision: Decision) => Promise<boolean>;
}

/** One difference: both values, why it matters, and what the agent can do about it. */
export function FindingCard(props: Props) {
  const { item, carrierName, isOpen, error } = props;
  const { finding, isSupplied, acceptance } = item;
  const { itemId, result, materiality, reason, current, quote } = finding;
  const isLoss = result === 'lost' || result === 'reduced';

  return (
    <li id={itemId} className={isOpen ? 'finding finding-open' : 'finding'}>
      <div className="finding-head">
        <h3 tabIndex={-1}>{catalogue[itemId].label}</h3>
        <StatusLabel tone={resultText[result].tone}>{resultLabel(itemId, result)}</StatusLabel>
        <span className={`matters matters-${materiality}`}>{materialityText[materiality]}</span>
      </div>

      <dl className="values">
        <div>
          <dt>Today</dt>
          <dd>{describe(itemId, current)}</dd>
        </div>
        <div className={`values-quote values-${result}`}>
          <dt>{carrierName}</dt>
          <dd>
            {quote.status === 'unknown' ? 'Not stated' : describe(itemId, quote)}
            {isSupplied && <small>Supplied by you</small>}
          </dd>
        </div>
      </dl>
      <p className="finding-reason">{reason}</p>

      {isOpen && acceptance && (
        <p className="finding-changed">
          Open again: a value changed. The client was going to be asked to accept{' '}
          {describe(itemId, acceptance.quote)} in place of {describe(itemId, acceptance.current)}.
        </p>
      )}
      {isLoss && (isOpen ? <Resolve {...props} /> : <Accepted {...props} />)}
      {result === 'unclear' && current.status === 'unknown' && <UnknownToday {...props} />}
      {item.canSupply && <Supply key={String(isSupplied)} {...props} />}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** Restore the cover, or ask the client to do without it. */
function Resolve({ item, policyId, pending, onDecide }: Props) {
  const { finding, restore } = item;
  const { itemId, current, quote } = finding;
  return (
    <div className="resolve">
      {restore?.offered && (
        <div className="resolve-part">
          <h4>Restore it</h4>
          <ul className="restore">
            {restore.options.map((option) => (
              <li key={option.endorsementId}>
                <div>
                  <strong>{option.label}</strong>
                  <p>
                    {priceChange(option.changeCents)} a year, so {dollars(option.premiumCents)} in
                    all.{' '}
                    {option.matchesCurrent
                      ? 'At least as much as today.'
                      : 'Still less than today, so it would stay open.'}
                  </p>
                  {option.makesWorse.length > 0 && (
                    <p className="restore-worse">
                      Makes worse: {listOf(option.makesWorse.map((id) => catalogue[id].label))}
                    </p>
                  )}
                </div>
                <Button
                  aria-label={`Add: ${option.label}`}
                  loading={isSaving(pending, 'endorsements', option.endorsementId)}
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
      )}
      {restore && !restore.offered && (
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
      )}
      <AcceptForm
        title={restore?.offered ? 'Or leave it out' : 'Leave it out'}
        itemId={itemId}
        initial={item.acceptance?.reason ?? ''}
        saving={isSaving(pending, 'acceptances', itemId)}
        onSubmit={(reason) =>
          onDecide({ kind: 'acceptances', id: itemId, body: { reason, current, quote } })
        }
      />
    </div>
  );
}

function Accepted({ item, pending, onDecide }: Props) {
  const { finding, acceptance } = item;
  const id = finding.itemId;
  return (
    <div className="decided">
      <p>
        <strong>The client will be asked to accept this.</strong> Your reason: “{acceptance?.reason}
        ”
      </p>
      <Button
        aria-label={`Withdraw: ${catalogue[id].label}`}
        loading={isSaving(pending, 'acceptances', id)}
        onClick={() => {
          void onDecide({ kind: 'acceptances', id, undo: true });
        }}
      >
        Withdraw
      </Button>
    </div>
  );
}

function UnknownToday({ item, policyId }: Props) {
  const { itemId } = item.finding;
  return (
    <p className="finding-changed">
      The current policy’s value was left unknown, so nobody can say what changes.{' '}
      <Link to={`/policies/${policyId}#${itemId}`}>Find it in the policy</Link>
    </p>
  );
}

/** For a value that the carrier left out of its quote. */
function Supply({ item, carrierName, pending, onDecide }: Props) {
  const { finding, isSupplied } = item;
  const id: ItemId = finding.itemId;
  const [changing, setChanging] = useState(false);
  const saving = isSaving(pending, 'supplied', id);

  if (isSupplied && !changing) {
    return (
      <div className="decided">
        <p>{carrierName}’s quote does not state this. You entered it.</p>
        <div className="item-actions">
          <Button
            aria-label={`Change: ${catalogue[id].label}`}
            onClick={() => {
              setChanging(true);
            }}
          >
            Change
          </Button>
          <Button
            aria-label={`Remove value: ${catalogue[id].label}`}
            loading={saving}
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
    <div className="resolve supply">
      <p>
        {carrierName}’s quote does not state this. Ask {carrierName}, then enter what they say. It
        will be shown as supplied by you.
      </p>
      <ItemForm
        itemId={id}
        initial={isSupplied ? finding.quote : null}
        autoFocus={changing}
        saving={saving}
        error={undefined}
        question={`What does ${carrierName} say?`}
        unknownLabel={null}
        submitLabel="Save this value"
        onConfirm={(value) => {
          void onDecide({ kind: 'supplied', id, body: value }).then((saved) => {
            if (saved) setChanging(false);
          });
        }}
      />
    </div>
  );
}

const isSaving = (pending: Decision | undefined, kind: Decision['kind'], id: string) =>
  pending?.kind === kind && pending.id === id;

const priceChange = (cents: number) =>
  cents < 0 ? `${dollars(-cents)} less` : `${dollars(cents)} more`;
