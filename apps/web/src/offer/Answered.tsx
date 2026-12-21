import type { ClientOffer } from '@parity/contracts';

import { OfferRecord } from '../OfferRecord';
import { dateTime, listOf } from '../wording';
import { Lost } from './Lost';
import type { LostAnswer } from './Lost';
import { startText } from './start-text';

interface Props {
  offer: ClientOffer;
  /** What the client answered here, if another answer was first. */
  lost: LostAnswer | null;
  isLoading: boolean;
  onReload: () => void;
}

function headingOf(carrierName: string, isBound: boolean, isLost: boolean) {
  if (isBound) return `Your new policy with ${carrierName} is set up`;
  return isLost ? 'This offer is already signed' : 'You signed';
}

/** After the client's answer: what they said, and what happens next. */
export function Answered({ offer, lost, isLoading, onReload }: Props) {
  const { snapshot, signature, sentBack, bound } = offer;
  const { carrier, business, items } = snapshot;
  if (sentBack) {
    const refused = items.filter(({ finding }) => sentBack.items.includes(finding.itemId));
    return (
      <section className="offer-done">
        <title>{`Sent back | Parity`}</title>
        <p className="case-name">{business}</p>
        <h1 className="page-title" tabIndex={-1}>
          {lost ? 'This offer was already sent back' : 'You sent it back'}
        </h1>
        {lost && <Lost lost={lost} offer={offer} />}
        <p>
          Nothing was signed, and your current policy stays as it is. Your agent sees{' '}
          {lost ? 'the answer below' : 'your answer'} and can send you a new link. This one stops
          working then.
        </p>
        <dl className="offer-why">
          {refused.length > 0 && (
            <div>
              <dt>{lost ? 'Not accepted' : 'You did not accept'}</dt>
              <dd>{listOf(refused.map(({ words }) => words.label))}</dd>
            </div>
          )}
          {sentBack.note !== null && (
            <div>
              <dt>{lost ? 'The note' : 'Your note'}</dt>
              <dd className="typed-text">{sentBack.note}</dd>
            </div>
          )}
          <div>
            <dt>Sent</dt>
            <dd>{dateTime.format(new Date(sentBack.at))}</dd>
          </div>
        </dl>
      </section>
    );
  }
  return (
    <section className="offer-done">
      <title>{`${bound ? 'Your new policy' : 'Signed'} | Parity`}</title>
      <p className="case-name">{business}</p>
      <h1 className="page-title" tabIndex={-1}>
        {headingOf(carrier.name, Boolean(bound), Boolean(lost))}
      </h1>
      {lost && <Lost lost={lost} offer={offer} />}
      {bound ? (
        <p>This is exactly what was signed. Print it or save it as a PDF to keep it.</p>
      ) : (
        <p>
          Your agent can now complete the switch to {carrier.name}. If you change your mind, call
          your agent before that.
        </p>
      )}
      <p>{startText(snapshot.startsOn, bound !== null)}</p>
      {!bound && (
        <button type="button" className="button" aria-disabled={isLoading} onClick={onReload}>
          {isLoading ? 'Checking…' : 'Check if it is complete'}
        </button>
      )}
      {signature && <OfferRecord snapshot={snapshot} signature={signature} bound={bound} />}
    </section>
  );
}
