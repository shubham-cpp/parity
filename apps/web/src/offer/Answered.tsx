import type { ClientOffer } from '@parity/contracts';
import { labelOf } from '@parity/coverage';
import { OfferRecord } from '../OfferRecord';
import { dateTime, listOf } from '../wording';

interface Props {
  offer: ClientOffer;
  isLoading: boolean;
  onReload: () => void;
}

/** After the client's answer: what they said, and what happens next. */
export function Answered({ offer, isLoading, onReload }: Props) {
  const { snapshot, signature, sentBack, bound } = offer;
  const { carrier, business } = snapshot;
  if (sentBack) {
    return (
      <section className="offer-done">
        <title>{`Sent back | Parity`}</title>
        <p className="case-name">{business}</p>
        <h1 className="page-title" tabIndex={-1}>
          You sent it back
        </h1>
        <p>
          Nothing was signed, and your current policy stays as it is. Your agent sees your answer
          and can send you a new link. This one stops working then.
        </p>
        <dl className="offer-why">
          {sentBack.items.length > 0 && (
            <div>
              <dt>You did not accept</dt>
              <dd>{listOf(sentBack.items.map(labelOf))}</dd>
            </div>
          )}
          {sentBack.note !== null && (
            <div>
              <dt>Your note</dt>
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
        {bound ? `Your policy with ${carrier.name} is in place` : 'You signed'}
      </h1>
      {bound ? (
        <p>This is exactly what you signed. Print it or save it as a PDF to keep it.</p>
      ) : (
        <>
          <p>
            Your agent can now complete the switch to {carrier.name}. Until then your current policy
            stays in place, so do not cancel it yourself. If you change your mind, call your agent
            before the switch is complete.
          </p>
          <button type="button" className="button" aria-disabled={isLoading} onClick={onReload}>
            {isLoading ? 'Checking…' : 'Check if it is complete'}
          </button>
        </>
      )}
      {signature && <OfferRecord snapshot={snapshot} signature={signature} bound={bound} />}
    </section>
  );
}
