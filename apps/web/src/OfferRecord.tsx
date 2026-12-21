import './offer-record.css';
import type { Offer } from '@parity/contracts';
import { dollars, itemIds } from '@parity/coverage';

import { dateTime, dayText } from './wording';

interface Props {
  snapshot: Offer['snapshot'];
  signature: NonNullable<Offer['signature']>;
  bound: Offer['bound'];
}

/** What was signed, and the policy that came of it. The agent and the client see and print the same. */
export function OfferRecord({ snapshot, signature, bound }: Props) {
  const { business, carrier, premiumCents, startsOn, items, endorsements, answers } = snapshot;
  const { statement, message } = snapshot;
  const accepted = items.filter(({ acceptedBecause }) => acceptedBecause !== null);
  // A list to look things up in, so it has the order of a policy and not that of the offer.
  const rest = items
    .filter(({ acceptedBecause }) => acceptedBecause === null)
    .toSorted((a, b) => itemIds.indexOf(a.finding.itemId) - itemIds.indexOf(b.finding.itemId));
  return (
    <article className="card record" aria-labelledby="record">
      <p className="record-demo">
        Demo only. This is not a real policy, and no real payment was made.
      </p>
      <h2 id="record">{bound ? 'Policy confirmation' : 'What was signed'}</h2>
      <dl>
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
        <div>
          <dt>Starts</dt>
          <dd>{dayText(startsOn)}</dd>
        </div>
        {bound && (
          <div>
            <dt>Bound</dt>
            <dd>{dateTime.format(new Date(bound.at))}</dd>
          </div>
        )}
      </dl>

      {accepted.length > 0 && (
        <section>
          <h3>Accepted changes</h3>
          <ul className="record-accepted">
            {accepted.map(({ finding, acceptedBecause, words }) => (
              <li key={finding.itemId}>
                <strong>{words.label}</strong>
                <span>
                  Before: {words.today}. Now: {words.offered}.
                </span>
                {words.accepting && <span>{words.accepting}</span>}
                <span>Agent’s reason: {acceptedBecause}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {rest.length > 0 && (
        <section>
          <h3>{accepted.length > 0 ? 'The rest of the coverage' : 'Coverage'}</h3>
          {accepted.length === 0 && <p>No change had to be accepted.</p>}
          <dl className="record-coverage">
            {rest.map(({ finding: { itemId }, words }) => (
              <div key={itemId}>
                <dt>{words.label}</dt>
                <dd>{words.offered}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {endorsements.length > 0 && (
        <section>
          <h3>Added to the quote</h3>
          <dl>
            {endorsements.map(({ id, label, priceCents }) => (
              <div key={id}>
                <dt>{label}</dt>
                <dd>{dollars(priceCents)} a year, part of the price</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {message && (
        <section>
          <h3>What the agent wrote</h3>
          <p className="typed-text">{message}</p>
        </section>
      )}

      {answers.length > 0 && (
        <section>
          <h3>Answers about the business</h3>
          <dl>
            {answers.map(({ id, text, answer }) => (
              <div key={id}>
                <dt>{text}</dt>
                <dd>{answer}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section>
        <h3>Signature</h3>
        <p>“{statement}”</p>
        <p className="record-name">{signature.name}</p>
        <p>
          Typed on {dateTime.format(new Date(signature.at))}. A typed name in this demo is not a
          legal signature, and nobody checked who typed it.
        </p>
        <dl>
          <div>
            <dt>Fingerprint</dt>
            <dd>{shortened(signature.fingerprint)}</dd>
          </div>
        </dl>
        <p>
          The start of a code worked out from everything that was signed. It is the same on the
          agent’s copy and on the client’s.
        </p>
      </section>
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

/** Enough to compare two copies by eye. */
const shortened = (fingerprint: string) => fingerprint.slice(0, 12).replaceAll(/.{4}(?=.)/g, '$& ');
