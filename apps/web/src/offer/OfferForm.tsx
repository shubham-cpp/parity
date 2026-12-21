import type { ClientOffer, OfferItem } from '@parity/contracts';
import type { ItemId } from '@parity/coverage';
import { StatusLabel } from '@parity/ui/plain';
import { useEffect, useRef, useState } from 'react';

import { isUnanswered, messageOf, RequestError } from '../request';
import { useOneAtATime } from '../useOneAtATime';
import {
  dollars,
  findingTone,
  isWorse,
  listOf,
  offerPrice,
  plural,
  unchangedText,
} from '../wording';
import { openOffer, refuseOffer, signOffer } from './client-offer';
import type { LostAnswer } from './Lost';
import { Previous } from './Previous';
import { enteredFor, rememberEntered } from './remembered';
import type { Choice } from './remembered';
import { startText } from './start-text';

/** As in the contracts, which this page does not load. A test compares them. */
export const limits = { name: 100, note: 500 };

interface Props {
  token: string;
  offer: ClientOffer;
  /** Signed or sent back. `lost` is what was answered here, if another window was first. */
  onAnswered: (offer: ClientOffer, lost: LostAnswer | null) => void;
  /** The link stopped working. */
  onGone: (error: RequestError) => void;
}

/** What changes, and the client's answer to it: a signature, or sending it back. */
export function OfferForm({ token, offer, onAnswered, onGone }: Props) {
  const { snapshot, fingerprint } = offer;
  const { items, carrier, answers } = snapshot;
  const answersList = useRef<HTMLDetailsElement>(null);
  const asked = items.filter(({ acceptedBecause }) => acceptedBecause !== null);
  const better = items.filter(
    ({ finding: { result } }) => result === 'improved' || result === 'gained',
  );
  const rest = items.filter((item) => !asked.includes(item) && !better.includes(item));

  const [entered] = useState(() => enteredFor(fingerprint));
  const [choices, setChoices] = useState(entered.choices);
  const [name, setName] = useState(entered.name);
  const [agreed, setAgreed] = useState(false);
  const [note, setNote] = useState(entered.note);
  const [wantsToSendBack, setWantsToSendBack] = useState(entered.wantsToSendBack);
  useEffect(() => {
    rememberEntered(fingerprint, { choices, name, note, wantsToSendBack });
  }, [fingerprint, choices, name, note, wantsToSendBack]);
  /** Set by the first try, so that nothing is marked as wrong before. */
  const [isChecked, setIsChecked] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const runOne = useOneAtATime();

  const idsOf = (choice: Choice | undefined) =>
    asked.map(({ finding }) => finding.itemId).filter((itemId) => choices[itemId] === choice);
  const kept = idsOf('keep');
  const keptLabels = asked
    .filter(({ finding }) => kept.includes(finding.itemId))
    .map(({ words }) => words.label);
  const isSendingBack = wantsToSendBack || kept.length > 0;

  /** `lost` says what is lost when another answer turns out to be stored already. */
  async function answer(
    send: () => Promise<ClientOffer>,
    isSame: (now: ClientOffer) => boolean,
    lost: LostAnswer,
  ) {
    setIsSending(true);
    setError('');
    try {
      onAnswered(await send(), null);
    } catch (error_) {
      const now = await stored(error_);
      if (now instanceof RequestError) onGone(now);
      else if (now) onAnswered(now, isSame(now) ? null : lost);
      else {
        setError(
          isUnanswered(error_)
            ? 'The connection was lost, so your answer may not have arrived. What you entered is still here. Please try again.'
            : messageOf(error_),
        );
      }
    }
    setIsSending(false);
  }

  /** After a failure the server may have an answer already, because only its reply got lost. */
  async function stored(cause: unknown): Promise<ClientOffer | RequestError | null> {
    if (isGone(cause)) return cause;
    if (!isUnanswered(cause) && !(cause instanceof RequestError && cause.status === 409)) {
      return null;
    }
    // A chain, not try and catch around a choice, which React Compiler cannot compile yet.
    return await openOffer(token).then(
      (now) => (now.signature || now.sentBack ? now : null),
      (error_: unknown) => (isGone(error_) ? error_ : null),
    );
  }

  function sign(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setIsChecked(true);
    const [open] = idsOf(undefined);
    const missing = firstMissing(open, name, agreed);
    if (missing) {
      form.ownerDocument.getElementById(missing)?.focus();
      return;
    }
    const acknowledged = idsOf('accept');
    const signer = name.trim();
    void runOne(() =>
      answer(
        () => signOffer(token, { name, fingerprint, acknowledged, agreed: true }),
        ({ signature }) =>
          signature?.name === signer && isSameSet(signature.acknowledged, acknowledged),
        { kind: 'signature', name: signer },
      ),
    );
  }

  function sendBack(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsChecked(true);
    if (kept.length === 0 && !note.trim()) {
      document.getElementById('note')?.focus();
      return;
    }
    const written = note.trim() || null;
    void runOne(() =>
      answer(
        () => refuseOffer(token, { items: kept, note: written }),
        ({ sentBack }) => sentBack?.note === written && isSameSet(sentBack.items, kept),
        { kind: 'refusal', labels: keptLabels, note: written },
      ),
    );
  }

  return (
    <>
      <title>{`${carrier.name} for ${snapshot.business} | Parity`}</title>
      <Summary offer={offer} asked={asked} />
      <Previous snapshot={snapshot} />

      {asked.length > 0 && (
        <section aria-labelledby="asked" className="offer-section">
          <h2 id="asked">{plural(asked.length, 'thing')} to decide</h2>
          <ul className="rows offer-items">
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
          <ul className="rows offer-list">
            {better.map(({ finding: { itemId }, words }) => (
              <li key={itemId}>
                <strong>{words.label}</strong>
                <span>
                  Today: {words.today}. New policy: <b>{words.offered}</b>.
                </span>
                <small>{words.explanation}</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="more" className="offer-section">
        <h2 id="more">The rest of the offer</h2>
        {rest.length > 0 && (
          <details className="offer-fold">
            <summary>{unchangedText(rest)}</summary>
            <ul className="offer-list">
              {rest.map(({ finding: { itemId, result }, words }) => (
                <li key={itemId}>
                  <strong>{words.label}</strong>
                  <span>{result === 'same' ? `${words.offered}, as today` : words.result}</span>
                  <small>{words.explanation}</small>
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
      </section>

      {answers.length > 0 && (
        <section aria-labelledby="answers" className="offer-section">
          <h2 id="answers">{plural(answers.length, 'answer')} about your business</h2>
          <p className="offer-intro">
            Your agent gave these to {carrier.name}. The price and the coverage depend on them, and
            you confirm them when you sign. If one is wrong, send the offer back and say which.
          </p>
          <details ref={answersList} className="offer-fold">
            <summary>Read the questions and answers</summary>
            <dl className="offer-facts">
              {answers.map(({ id, text, answer: given }) => (
                <div key={id}>
                  <dt>{text}</dt>
                  <dd>{given}</dd>
                </div>
              ))}
            </dl>
          </details>
        </section>
      )}

      {/* Sending it back must be as easy to find as signing. */}
      {isSendingBack ? (
        <form className="card offer-answer" aria-labelledby="answer" noValidate onSubmit={sendBack}>
          <h2 id="answer" tabIndex={-1}>
            Send it back to your agent
          </h2>
          <p>
            {kept.length > 0
              ? `You do not accept: ${listOf(keptLabels)}.`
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
            <p id="note-error" className="field-error">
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
            <p className="meta">To sign instead, accept everything listed above.</p>
          )}
        </form>
      ) : (
        <form className="card offer-answer" aria-labelledby="answer" noValidate onSubmit={sign}>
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
            <p id="name-error" className="field-error">
              {isChecked && !name.trim() && 'Enter your full name.'}
            </p>
          </div>
          {answers.length > 0 && (
            <p>
              You confirm the answers about your business too.{' '}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  const list = answersList.current;
                  if (!list) return;
                  list.open = true;
                  list.querySelector('summary')?.focus();
                }}
              >
                Check the {plural(answers.length, 'answer')}
              </button>
            </p>
          )}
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
            <p id="agreed-error" className="field-error">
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
                // Not while a signature is on its way.
                void runOne(() => {
                  setWantsToSendBack(true);
                  setIsChecked(false);
                  setError('');
                  focusSoon('answer');
                  return Promise.resolve();
                });
              }}
            >
              Send it back instead
            </button>
          </div>
          <p className="meta">
            Take your time. Nothing changes until you sign and your agent completes the switch.
          </p>
        </form>
      )}
    </>
  );
}

/**
 * The link does not work. The server words it differently when there were too many wrong links, but
 * to the client it is the same, and waiting would not help.
 */
export const isGone = (error: unknown): error is RequestError =>
  error instanceof RequestError && (error.status === 404 || error.code === 'TOO_MANY_TRIES');

const isSameSet = (a: readonly ItemId[], b: readonly ItemId[]) =>
  a.length === b.length && a.every((itemId) => b.includes(itemId));

/** The id of the first field that the signature still needs. */
function firstMissing(open: ItemId | undefined, name: string, agreed: boolean) {
  if (open) return `accept-${open}`;
  if (!name.trim()) return 'name';
  return agreed ? null : 'agreed';
}

/** The other form is there after the next render. */
const focusSoon = (id: string) => {
  setTimeout(() => document.getElementById(id)?.focus());
};

function Failure({ error }: { error: string }) {
  return <div role="alert">{error && <p className="field-error">{error}</p>}</div>;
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
      <p className="offer-start">
        <strong>When does the new policy start?</strong> {startText(snapshot.startsOn, false)}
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
  const { finding, currentFrom, quoteFrom, acceptedBecause, words } = item;
  const { itemId, current, reason } = finding;
  const { label } = words;
  return (
    <li className="offer-item">
      <div className="offer-item-head">
        <h3>{label}</h3>
        <StatusLabel tone={findingTone(finding)}>{words.result}</StatusLabel>
      </div>
      <p className="offer-what">{words.explanation}</p>
      <dl className="values">
        <div>
          <dt>Today</dt>
          <dd>
            {words.today}
            {currentFrom === 'agent' && current.status !== 'unknown' && (
              <small>Entered by your agent</small>
            )}
          </dd>
        </div>
        <div>
          <dt>New policy</dt>
          <dd>
            {words.offered}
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
      {words.accepting && <p className="offer-accepting">{words.accepting}</p>}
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
      <p id={`error-${itemId}`} className="field-error">
        {isMissing && `Choose one for ${label}.`}
      </p>
    </li>
  );
}
