import type { ClientOffer, OfferItem } from '@parity/contracts';
import { explanations, labelOf, type ItemId } from '@parity/coverage';
import { useRef, useState } from 'react';
import { isUnanswered, messageOf, RequestError } from '../request';
import {
  describe,
  dollars,
  isWorse,
  listOf,
  offerPrice,
  plural,
  resultLabel,
  resultText,
} from '../wording';
import { openOffer, refuseOffer, signOffer } from './client-offer';

/** As in the contracts, which this page does not load. A test compares them. */
export const limits = { name: 100, note: 500 };

type Choice = 'accept' | 'keep';

interface Props {
  token: string;
  offer: ClientOffer;
  /** Signed or sent back, here or in another window. */
  onAnswered: (offer: ClientOffer) => void;
  /** The link stopped working. */
  onGone: (error: RequestError) => void;
}

/** What changes, and the client's answer to it: a signature, or sending it back. */
export function OfferForm({ token, offer, onAnswered, onGone }: Props) {
  const { snapshot, fingerprint } = offer;
  const { items, carrier } = snapshot;
  const asked = items.filter(({ acceptedBecause }) => acceptedBecause !== null);
  const better = items.filter(
    ({ finding: { result } }) => result === 'improved' || result === 'gained',
  );
  const rest = items.filter((item) => !asked.includes(item) && !better.includes(item));

  const [choices, setChoices] = useState<Partial<Record<ItemId, Choice>>>({});
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [note, setNote] = useState('');
  const [wantsToSendBack, setWantsToSendBack] = useState(false);
  /** Set by the first try, so that nothing is marked as wrong before. */
  const [isChecked, setIsChecked] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const isBusy = useRef(false);

  const idsOf = (choice: Choice | undefined) =>
    asked.map(({ finding }) => finding.itemId).filter((itemId) => choices[itemId] === choice);
  const kept = idsOf('keep');
  const isSendingBack = wantsToSendBack || kept.length > 0;

  async function answer(send: () => Promise<ClientOffer>) {
    if (isBusy.current) return; // a second tap
    isBusy.current = true;
    setIsSending(true);
    setError('');
    try {
      onAnswered(await send());
    } catch (cause) {
      const now = await stored(cause);
      if (now instanceof RequestError) onGone(now);
      else if (now) onAnswered(now);
      else {
        setError(
          isUnanswered(cause)
            ? 'The connection was lost, so your answer may not have arrived. What you entered is still here. Please try again.'
            : messageOf(cause),
        );
      }
    }
    isBusy.current = false;
    setIsSending(false);
  }

  /** After a failure the server may have an answer already, because only its reply got lost. */
  async function stored(cause: unknown): Promise<ClientOffer | RequestError | null> {
    if (isGone(cause)) return cause;
    if (!isUnanswered(cause) && !(cause instanceof RequestError && cause.status === 409)) {
      return null;
    }
    try {
      const now = await openOffer(token);
      return now.signature || now.sentBack ? now : null;
    } catch (second) {
      return isGone(second) ? second : null;
    }
  }

  function sign(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setIsChecked(true);
    const [open] = idsOf(undefined);
    const missing = open ? `accept-${open}` : !name.trim() ? 'name' : !agreed ? 'agreed' : null;
    if (missing) {
      form.ownerDocument.getElementById(missing)?.focus();
      return;
    }
    const acknowledged = idsOf('accept');
    void answer(() => signOffer(token, { name, fingerprint, acknowledged, agreed: true }));
  }

  function sendBack(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsChecked(true);
    if (kept.length === 0 && !note.trim()) {
      document.getElementById('note')?.focus();
      return;
    }
    void answer(() => refuseOffer(token, { items: kept, note: note.trim() || null }));
  }

  return (
    <>
      <title>{`${carrier.name} for ${snapshot.business} | Parity`}</title>
      <Summary offer={offer} asked={asked} />

      {asked.length > 0 && (
        <section aria-labelledby="asked" className="offer-section">
          <h2 id="asked">{plural(asked.length, 'thing')} to decide</h2>
          <ul className="offer-items">
            {asked.map((item) => (
              <AskedItem
                key={item.finding.itemId}
                item={item}
                carrierName={carrier.name}
                choice={choices[item.finding.itemId]}
                isMissing={isChecked && !isSendingBack && !choices[item.finding.itemId]}
                onChoose={(choice) => {
                  setChoices((before) => ({ ...before, [item.finding.itemId]: choice }));
                }}
              />
            ))}
          </ul>
        </section>
      )}

      {better.length > 0 && (
        <section aria-labelledby="better" className="offer-section">
          <h2 id="better">What gets better</h2>
          <ul className="offer-list">
            {better.map(({ finding: { itemId, current, quote } }) => (
              <li key={itemId}>
                <strong>{labelOf(itemId)}</strong>
                <span>
                  {current.status === 'unknown' ? 'Not stated' : describe(itemId, current)} today,{' '}
                  <b>{describe(itemId, quote)}</b> in the new policy
                </span>
                <small>{explanations[itemId]}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="more" className="offer-section">
        <h2 id="more">The rest of the offer</h2>
        {rest.length > 0 && (
          <details className="offer-fold">
            <summary>{restText(rest)}</summary>
            <ul className="offer-list">
              {rest.map(({ finding: { itemId, result, quote } }) => (
                <li key={itemId}>
                  <strong>{labelOf(itemId)}</strong>
                  <span>
                    {result === 'same'
                      ? `${describe(itemId, quote)}, as today`
                      : resultText[result].label}
                  </span>
                  <small>{explanations[itemId]}</small>
                </li>
              ))}
            </ul>
          </details>
        )}
        <details className="offer-fold">
          <summary>How the price of {dollars(snapshot.premiumCents)} is made up</summary>
          <dl className="offer-facts">
            {snapshot.breakdown.map(({ label, amountCents }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{dollars(amountCents)}</dd>
              </div>
            ))}
          </dl>
        </details>
        <details className="offer-fold">
          <summary>
            {plural(snapshot.answers.length, 'answer')} your agent gave about your business
          </summary>
          <p>
            The price and the coverage depend on these. If one is wrong, send the offer back and say
            which.
          </p>
          <dl className="offer-facts">
            {snapshot.answers.map(({ id, text, type, answer }) => (
              <div key={id}>
                <dt>{text}</dt>
                <dd>
                  {typeof answer === 'boolean'
                    ? answer
                      ? 'Yes'
                      : 'No'
                    : type === 'money'
                      ? dollars(Number(answer))
                      : answer.toLocaleString('en-US')}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </section>

      {/* Sending it back must be as easy to find as signing. */}
      {isSendingBack ? (
        <form className="offer-answer" aria-labelledby="answer" noValidate onSubmit={sendBack}>
          <h2 id="answer" tabIndex={-1}>
            Send it back to your agent
          </h2>
          <p>
            {kept.length > 0
              ? `You do not accept: ${listOf(kept.map(labelOf))}.`
              : 'Nothing gets signed, and your current policy stays as it is.'}{' '}
            Your agent can change the offer and send you a new link.
          </p>
          <div className="offer-field">
            <label htmlFor="note">
              What should your agent change?{kept.length > 0 && ' (optional)'}
            </label>
            <textarea
              id="note"
              rows={3}
              maxLength={limits.note}
              value={note}
              aria-invalid={isChecked && kept.length === 0 && !note.trim()}
              aria-describedby="note-error"
              onChange={(event) => {
                setNote(event.target.value);
              }}
            />
            <p id="note-error" className="offer-error">
              {isChecked && kept.length === 0 && !note.trim() && 'Write what should change.'}
            </p>
          </div>
          <Failure error={error} />
          <div className="offer-actions">
            <button type="submit" className="button button-main" aria-disabled={isSending}>
              {isSending ? 'Sending…' : 'Send it back'}
            </button>
            {kept.length === 0 && (
              <button
                type="button"
                className="button"
                onClick={() => {
                  setWantsToSendBack(false);
                  setIsChecked(false);
                  setError('');
                  focusSoon('answer');
                }}
              >
                Go back to signing
              </button>
            )}
          </div>
          {kept.length > 0 && (
            <p className="offer-hint">To sign instead, accept everything listed above.</p>
          )}
        </form>
      ) : (
        <form className="offer-answer" aria-labelledby="answer" noValidate onSubmit={sign}>
          <h2 id="answer" tabIndex={-1}>
            Sign, or send it back
          </h2>
          <div className="offer-field">
            <label htmlFor="name">Your full name</label>
            <input
              id="name"
              type="text"
              autoComplete="name"
              maxLength={limits.name}
              value={name}
              aria-invalid={isChecked && !name.trim()}
              aria-describedby="name-error"
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
            <p id="name-error" className="offer-error">
              {isChecked && !name.trim() && 'Enter your full name.'}
            </p>
          </div>
          <div className="offer-field">
            <label className="offer-check">
              <input
                id="agreed"
                type="checkbox"
                checked={agreed}
                aria-invalid={isChecked && !agreed}
                aria-describedby="agreed-error"
                onChange={(event) => {
                  setAgreed(event.target.checked);
                }}
              />
              <span>{snapshot.statement}</span>
            </label>
            <p id="agreed-error" className="offer-error">
              {isChecked && !agreed && 'Check this box if you agree.'}
            </p>
          </div>
          <Failure error={error} />
          <div className="offer-actions">
            <button type="submit" className="button button-main" aria-disabled={isSending}>
              {isSending ? 'Signing…' : 'Sign'}
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                if (isBusy.current) return;
                setWantsToSendBack(true);
                setIsChecked(false);
                setError('');
                focusSoon('answer');
              }}
            >
              Send it back instead
            </button>
          </div>
          <p className="offer-hint">
            Take your time. Nothing changes until you sign and your agent completes the switch.
          </p>
        </form>
      )}
    </>
  );
}

const isGone = (error: unknown): error is RequestError =>
  error instanceof RequestError && error.status === 404;

/** The other form is there after the next render. */
const focusSoon = (id: string) => {
  setTimeout(() => document.getElementById(id)?.focus());
};

function Failure({ error }: { error: string }) {
  return <div role="alert">{error && <p className="offer-error offer-failure">{error}</p>}</div>;
}

/** The price and what is given up for it, in one look. */
function Summary({ offer: { snapshot }, asked }: { offer: ClientOffer; asked: OfferItem[] }) {
  const { carrier, business, premiumCents, currentPremiumCents, items } = snapshot;
  const worse = asked.filter(({ finding }) => isWorse(finding.result)).length;
  const unclear = asked.length - worse;
  const price = offerPrice(snapshot);
  const most = Math.max(premiumCents, currentPremiumCents ?? 0) || 1;
  return (
    <section className="offer-summary">
      <p className="case-name">{business}</p>
      <h1 className="page-title" tabIndex={-1}>
        {price}
        {worse > 0 && ` and give up ${plural(worse, 'thing')}`}
      </h1>
      <p className="lede">
        Your agent suggests that you move your business insurance to {carrier.name}.{' '}
        {worse === 0 && `None of the ${items.length} items we compared is known to get worse. `}
        {unclear > 0 &&
          `For ${plural(unclear, 'item')}, your current policy does not say what you have today. `}
        Read what changes, then sign it or send it back.
      </p>
      <dl className="offer-prices">
        {currentPremiumCents !== null && (
          <div>
            <dt>Today</dt>
            <dd>{dollars(currentPremiumCents)} a year</dd>
            <span className="offer-bar" aria-hidden>
              <i style={{ width: `${(currentPremiumCents / most) * 100}%` }} />
            </span>
          </div>
        )}
        <div className="offer-price-new">
          <dt>{carrier.name}</dt>
          <dd>{dollars(premiumCents)} a year</dd>
          <span className="offer-bar" aria-hidden>
            <i style={{ width: `${(premiumCents / most) * 100}%` }} />
          </span>
        </div>
      </dl>
    </section>
  );
}

interface AskedProps {
  item: OfferItem;
  carrierName: string;
  choice: Choice | undefined;
  isMissing: boolean;
  onChoose: (choice: Choice) => void;
}

/** One thing that the client gives up, and whether they accept that. */
function AskedItem({ item, carrierName, choice, isMissing, onChoose }: AskedProps) {
  const { finding, currentFrom, quoteFrom, acceptedBecause } = item;
  const { itemId, result, current, quote, reason } = finding;
  const label = labelOf(itemId);
  return (
    <li className="offer-item">
      <div className="offer-item-head">
        <h3>{label}</h3>
        <span className={`offer-result offer-result-${resultText[result].tone}`}>
          {resultLabel(itemId, result)}
        </span>
      </div>
      <p className="offer-what">{explanations[itemId]}</p>
      <dl className="offer-values">
        <div>
          <dt>Today</dt>
          <dd>
            {current.status === 'unknown'
              ? 'Your current policy does not say'
              : describe(itemId, current)}
            {currentFrom === 'agent' && <small>Entered by your agent</small>}
          </dd>
        </div>
        <div>
          <dt>New policy</dt>
          <dd>
            {describe(itemId, quote)}
            {quoteFrom === 'agent' && <small>Your agent asked {carrierName}</small>}
          </dd>
        </div>
      </dl>
      <dl className="offer-why">
        <div>
          <dt>Why it matters</dt>
          <dd>{reason}</dd>
        </div>
        <div>
          <dt>Your agent’s reason</dt>
          <dd>{acceptedBecause}</dd>
        </div>
      </dl>
      <fieldset className="offer-choice" aria-describedby={`error-${itemId}`}>
        <legend className="visually-hidden">Do you accept this? {label}</legend>
        {(['accept', 'keep'] as const).map((value) => (
          <label key={value}>
            <input
              id={`${value}-${itemId}`}
              type="radio"
              name={itemId}
              checked={choice === value}
              onChange={() => {
                onChoose(value);
              }}
            />
            {value === 'accept' ? 'I accept this' : 'I don’t accept this'}
          </label>
        ))}
      </fieldset>
      <p id={`error-${itemId}`} className="offer-error">
        {isMissing && `Choose one for ${label}.`}
      </p>
    </li>
  );
}

function restText(items: readonly OfferItem[]): string {
  const same = items.filter(({ finding }) => finding.result === 'same').length;
  const others = items.length - same;
  return [
    same > 0 && `${plural(same, 'item')} stay${same === 1 ? 's' : ''} the same`,
    others > 0 && `${plural(others, 'item')} ${others === 1 ? 'does' : 'do'} not apply to you`,
  ]
    .filter(Boolean)
    .join(', ');
}
