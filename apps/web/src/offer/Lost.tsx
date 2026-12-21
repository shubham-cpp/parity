import type { ClientOffer } from '@parity/contracts';

import { dateTime, listOf } from '../wording';

/** An answer that came after another one, so the server did not take it. */
export type LostAnswer =
  | { kind: 'signature'; name: string }
  | { kind: 'refusal'; labels: string[]; note: string | null };

/** Keeps what the client wrote in sight, because it is nowhere else. */
export function Lost({ lost, offer }: { lost: LostAnswer; offer: ClientOffer }) {
  const { signature, sentBack } = offer;
  const at = signature?.at ?? sentBack?.at;
  const tried = lost.kind === 'signature' ? `sign as ${lost.name}` : 'send this offer back';
  const came = signature ? `signed as ${signature.name}` : 'sent back';
  return (
    <div role="alert" className="card offer-lost">
      <h2>Your answer was not recorded</h2>
      <p>
        You tried to {tried}, but the offer had already been {came}
        {at && ` on ${dateTime.format(new Date(at))}`}. Only the first answer counts. If that one
        was not yours, or you want something else, call your agent.
      </p>
      {lost.kind === 'refusal' && (
        <dl className="offer-why">
          {lost.labels.length > 0 && (
            <div>
              <dt>You did not accept</dt>
              <dd>{listOf(lost.labels)}</dd>
            </div>
          )}
          {lost.note !== null && (
            <div>
              <dt>Your note, which you can copy</dt>
              <dd className="typed-text">{lost.note}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}
