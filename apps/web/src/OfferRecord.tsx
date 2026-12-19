import './offer-record.css';
import type { Offer } from '@parity/contracts';
import { labelOf } from '@parity/coverage';
import { dateTime, describe, dollars, offerFacts } from './wording';

interface Props {
  snapshot: Offer['snapshot'];
  signature: NonNullable<Offer['signature']>;
  bound: Offer['bound'];
}

/** What was signed, and the policy that came of it. The agent and the client see and print the same. */
export function OfferRecord({ snapshot, signature, bound }: Props) {
  const { business, carrier, premiumCents, items, statement } = snapshot;
  const accepted = items.filter(({ acceptedBecause }) => acceptedBecause !== null);
  return (
    <article className="record" aria-labelledby="record">
      <p className="record-demo">
        Demo only. This is not a real policy, and no real payment was made.
      </p>
      <h2 id="record">{bound ? 'Policy confirmation' : 'What you signed'}</h2>
      <dl className="record-facts">
        {bound && (
          <div className="record-number">
            <dt>Policy number</dt>
            <dd>{bound.policyNumber}</dd>
          </div>
        )}
        <div>
          <dt>Business</dt>
          <dd>{business}</dd>
        </div>
        <div>
          <dt>Carrier</dt>
          <dd>{carrier.name}</dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>{dollars(premiumCents)} a year</dd>
        </div>
        {bound && (
          <div>
            <dt>Bound</dt>
            <dd>{dateTime.format(new Date(bound.at))}</dd>
          </div>
        )}
      </dl>

      <h3>Coverage</h3>
      <dl className="record-coverage">
        {items.map(({ finding: { itemId, quote } }) => (
          <div key={itemId}>
            <dt>{labelOf(itemId)}</dt>
            <dd>{describe(itemId, quote)}</dd>
          </div>
        ))}
      </dl>

      <h3>Changes accepted with the signature</h3>
      {accepted.length === 0 ? (
        <p>None. Nothing known was given up.</p>
      ) : (
        <ul className="record-accepted">
          {accepted.map(({ finding, acceptedBecause }) => (
            <li key={finding.itemId}>
              <strong>{labelOf(finding.itemId)}</strong>
              <span>{offerFacts(finding)}</span>
              <span>Agent’s reason: {acceptedBecause}</span>
            </li>
          ))}
        </ul>
      )}

      <h3>Signature</h3>
      <p>“{statement}”</p>
      <p className="record-name">{signature.name}</p>
      <p>
        Typed on {dateTime.format(new Date(signature.at))}. A typed name in this demo is not a legal
        signature, and nobody checked who typed it.
      </p>
      <button
        type="button"
        className="button record-print"
        onClick={() => {
          window.print();
        }}
      >
        Print or save as PDF
      </button>
    </article>
  );
}
