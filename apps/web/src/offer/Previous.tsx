import type { Snapshot } from '@parity/contracts';
import { dateTime } from '../wording';

/** After a refusal: what the client said, and what came of it. With it, what the agent writes. */
export function Previous({ snapshot: { previous, message } }: { snapshot: Snapshot }) {
  if (!previous && !message) return null;
  return (
    <section aria-labelledby="previous" className="offer-section offer-previous">
      <h2 id="previous">
        {previous ? 'You sent the last offer back' : 'A message from your agent'}
      </h2>
      {previous && (
        <p>
          That was {previous.carrierName}’s offer, on{' '}
          {dateTime.format(new Date(previous.sentBackAt))}.
        </p>
      )}
      <dl className="offer-why">
        {previous && previous.note !== null && (
          <div>
            <dt>Your note</dt>
            <dd className="typed-text">{previous.note}</dd>
          </div>
        )}
        {previous?.items.map(({ itemId, label, was, now }) => (
          <div key={itemId}>
            <dt>{label}</dt>
            <dd>Then: {was}</dd>
            <dd>
              Now: <strong>{now}</strong>
            </dd>
          </div>
        ))}
        {message && (
          <div>
            <dt>Your agent writes</dt>
            <dd className="typed-text">{message}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
