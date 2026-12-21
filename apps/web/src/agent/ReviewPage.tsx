import type { AgentBlock, ReviewItem, ReviewView } from '@parity/contracts';
import { maxDaysAhead, noteLength } from '@parity/contracts/limits';
import { labelOf } from '@parity/coverage';
import type { ItemId } from '@parity/coverage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { decide, getReview, messageOf, sendOffer, sessionEnded } from '../api';
import type { Decision } from '../api';
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { StatusLabel } from '../StatusLabel';
import { useOneAtATime } from '../useOneAtATime';
import { Button, TextArea, TextField } from './controls';
import { FindingCard } from './FindingCard';
import { LoadProblem } from './LoadProblem';
import { Lockable, LockedNote } from './Locked';
import { NoQuote } from './NoQuote';
import { rememberLink } from './offer-link';
import { alwaysFresh } from './queries';
import { Steps } from './Steps';
import {
  afterReload,
  changeText,
  dayText,
  describe,
  differenceText,
  dollars,
  hasCoverage,
  plural,
  resultLabels,
  unchangedText,
} from './wording';

const reviewKey = (policyId: string, carrierId: string) => ['review', policyId, carrierId];

export function ReviewPage() {
  const { id = '', carrierId = '' } = useParams();
  const review = useQuery({
    queryKey: reviewKey(id, carrierId),
    queryFn: (context) => getReview(id, carrierId, context),
    ...alwaysFresh,
  });
  if (review.isPending) return <PageLoading />;
  if (!review.data || sessionEnded(review.error)) {
    return <LoadProblem what="quote" policyId={id} query={review} />;
  }
  const { data } = review;
  const { carrier, title, sent, returned, result } = data;
  return (
    <>
      <title>{`${carrier.name}’s quote for ${title} | Parity`}</title>
      <Steps policyId={id} current="review" sent={sent} needsAnswers={data.needsAnswers} />
      <header className="page-head">
        <p className="case-name">{title}</p>
        <PageTitle className="page-title">{carrier.name}’s quote</PageTitle>
        <LockedNote policyId={id} sent={sent} />
      </header>
      {returned && <Returned returned={returned} from={carrier.name} />}
      {result.status === 'quoted' ? (
        <Review
          key={`${id}/${carrierId}`}
          view={data}
          quoted={result}
          isReloadFailed={review.isRefetchError}
        />
      ) : (
        <NoQuote policyId={id} result={result} onRetry={() => void review.refetch()} />
      )}
      <p className="section-note review-back">
        <Link to={`/policies/${id}/quotes`}>All quotes</Link>
      </p>
    </>
  );
}

type Quoted = Extract<ReviewView['result'], { status: 'quoted' }>;

const openItems = ({ blocks }: Quoted): ItemId[] =>
  blocks.flatMap((block) => ('itemId' in block ? [block.itemId] : []));

/** An item that the agent has nothing to say about: it can be folded away. */
const isUnchanged = ({ finding, isSupplied }: ReviewItem) =>
  (finding.result === 'same' || finding.result === 'not_applicable') && !isSupplied;

/** A decision, and the item it was made for. An endorsement alone does not say that. */
interface Made {
  made: Decision;
  itemId?: ItemId;
}

interface ReviewProps {
  view: ReviewView;
  quoted: Quoted;
  isReloadFailed: boolean;
}

function Review({ view, quoted, isReloadFailed }: ReviewProps) {
  const { policyId, carrier, revision } = view;
  const queryClient = useQueryClient();
  const key = reviewKey(policyId, carrier.id);
  const open = openItems(quoted);
  const [news, setNews] = useState('');
  /** The element to go to, once the page shows the state that the decision led to. */
  const goTo = useRef<{ id: string; revision: number } | null>(null);

  const decision = useMutation({
    mutationFn: ({ made }: Made) => decide(policyId, carrier.id, revision, made),
    onSuccess: async (updated, { made, itemId }) => {
      // A reload that started earlier would bring the old state back.
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, updated);
      // The policy page has to load the new revision.
      queryClient.removeQueries({ queryKey: ['policy', policyId] });
      if (updated.result.status !== 'quoted') return;
      const id = nextItem(quoted, updated.result, itemId) ?? 'ready';
      goTo.current = { id, revision: updated.revision };
      setNews(newsOf(made, quoted, updated.result));
    },
    // The page shows something that is no longer true, or the demo has ended. Waits for the newest state
    // before it says what happened.
    onError: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  // A second decision, or an offer, would be about a state that the first one is just changing.
  const runOne = useOneAtATime();
  const decideNow = (change: Made) => runOne(() => decision.mutateAsync(change));

  // After every render, because the new state can arrive one render later than the reply.
  useEffect(() => {
    if (!goTo.current || revision < goTo.current.revision) return;
    const target = document.getElementById(goTo.current.id);
    if (!target) return;
    goTo.current = null;
    target.scrollIntoView({ block: 'start' });
    (target.querySelector('h3') ?? target).focus({ preventScroll: true });
  });

  const different = quoted.items.filter((item) => !isUnchanged(item));
  const unchanged = quoted.items.filter(isUnchanged);
  const { made, itemId: madeFor } = decision.variables ?? {};
  const pending = decision.isPending ? made : undefined;
  const error = decision.isError
    ? (isReloadFailed ? messageOf : afterReload)(decision.error)
    : undefined;
  // The item or the endorsement may be gone from the newest state.
  const hasPlace = madeFor
    ? different.some(({ finding }) => finding.itemId === madeFor)
    : quoted.endorsements.some(({ id }) => id === made?.id);
  const quoteOf = new Map(quoted.items.map(({ finding }) => [finding.itemId, finding.quote]));
  const valueOf = (itemId: ItemId) => quoteOf.get(itemId) ?? { status: 'unknown' as const };

  return (
    <>
      <p className="visually-hidden" role="status">
        {news}
      </p>
      {error && !hasPlace && (
        <p className="field-error review-error" role="alert">
          {error}
        </p>
      )}
      <Lockable sent={view.sent}>
        <div className="review">
          <div className="review-main">
            <section aria-labelledby="differences">
              <h2 id="differences">
                {different.length === 0
                  ? 'No item differs from today'
                  : `${plural(different.length, 'difference')}, most serious first`}
              </h2>
              <ul className="rows findings">
                {different.map((item) => (
                  <FindingCard
                    key={item.finding.itemId}
                    item={item}
                    policyId={policyId}
                    carrierName={carrier.name}
                    isOpen={open.includes(item.finding.itemId)}
                    hasCoverage={hasCoverage(item.finding.itemId, valueOf)}
                    pending={pending}
                    isLocked={view.sent !== null}
                    error={madeFor === item.finding.itemId ? error : undefined}
                    onDecide={(next) => decideNow({ made: next, itemId: item.finding.itemId })}
                  />
                ))}
              </ul>
            </section>

            {unchanged.length > 0 && (
              <details className="unchanged">
                <summary>{unchangedText(unchanged)}</summary>
                <ul>
                  {unchanged.map(({ finding: { itemId, result, current, quote, reason } }) => (
                    <li key={itemId}>
                      <strong>{labelOf(itemId)}</strong>
                      <span>
                        {result === 'same'
                          ? `${describe(itemId, quote)}, as today`
                          : `${resultLabels[result]}: ${changeText(itemId, current, quote)}. ${reason}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          {/* After the list, so that on a phone an agent works down to it and never has to go back up. */}
          <aside className="card review-aside" aria-label="This quote">
            <p className="quote-price meta">
              <strong className="price">{dollars(quoted.premiumCents)}</strong> a year
              {quoted.differenceCents !== null && (
                <span className="quote-difference">{differenceText(quoted.differenceCents)}</span>
              )}
            </p>
            <details className="breakdown">
              <summary>How the price is made up</summary>
              <dl>
                {quoted.breakdown.map(({ label, amountCents }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{dollars(amountCents)}</dd>
                  </div>
                ))}
              </dl>
            </details>

            {quoted.endorsements.length > 0 && (
              <section aria-labelledby="added">
                <h2 id="added" className="aside-title">
                  Added to this quote
                </h2>
                <ul className="added">
                  {quoted.endorsements.map(({ id, label, priceCents }) => (
                    <li key={id}>
                      <span>
                        {label}, {dollars(priceCents)} a year
                      </span>
                      <Button
                        aria-label={`Remove: ${label}`}
                        loading={pending?.id === id}
                        disabled={
                          view.sent !== null || (pending !== undefined && pending.id !== id)
                        }
                        onClick={() => {
                          void decideNow({ made: { kind: 'endorsements', id, undo: true } });
                        }}
                      >
                        Remove
                      </Button>
                      {error && !madeFor && made?.id === id && (
                        <p className="field-error" role="alert">
                          {error}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {quoted.blocks.length === 0 ? (
              <Ready view={view} quoted={quoted} isBusy={decision.isPending} runOne={runOne} />
            ) : (
              <section aria-labelledby="blocks">
                <h2 id="blocks" className="aside-title">
                  {plural(quoted.blocks.length, 'thing')} to resolve before the client can sign
                </h2>
                <ul className="blocks">
                  {quoted.blocks.map((block) =>
                    'itemId' in block ? (
                      <li key={block.itemId}>
                        <a
                          href={`#${block.itemId}`}
                          onClick={(event) => {
                            jump(event);
                          }}
                        >
                          {labelOf(block.itemId)}
                        </a>{' '}
                        {blockText(quoted, block)}
                      </li>
                    ) : (
                      <li key={block.rule}>The price of this quote is not valid.</li>
                    ),
                  )}
                </ul>
              </section>
            )}
          </aside>
        </div>
      </Lockable>

      {/* On a phone the price and what is left are out of sight while the agent works down the list. */}
      <div className="bottom-bar review-bar">
        <p>
          <strong>{dollars(quoted.premiumCents)}</strong> a year
          <span>{open.length === 0 ? 'Nothing left to resolve' : `${open.length} to resolve`}</span>
        </p>
        <a
          className="button"
          href={`#${open[0] ?? 'ready'}`}
          onClick={(event) => {
            jump(event, nextBelow(open));
          }}
        >
          {open.length === 0 ? 'Go to the summary' : 'Next one'}
        </a>
      </div>
    </>
  );
}

/** Why an item is open, in a few words. */
function blockText({ items }: Quoted, block: AgentBlock & { itemId: ItemId }): string {
  if (block.rule === 'value_unclear') return 'needs a value';
  const result = items.find(({ finding }) => finding.itemId === block.itemId)?.finding.result;
  return result === 'unclear' ? 'is not known today' : 'is worse than today';
}

interface ReadyProps {
  view: ReviewView;
  quoted: Quoted;
  /** A decision is being saved, so what would be sent is not known yet. */
  isBusy: boolean;
  /** Shared with the decisions. */
  runOne: ReturnType<typeof useOneAtATime>;
}

const twoDigits = (part: number) => String(part).padStart(2, '0');

/** A day of the agent's own calendar, as `<input type="date">` has it. */
function dayFromToday(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return [day.getFullYear(), twoDigits(day.getMonth() + 1), twoDigits(day.getDate())].join('-');
}

/** What the client will have to accept, and sending it to them. */
function Ready({ view, quoted, isBusy, runOne }: ReadyProps) {
  const { policyId, carrier, revision, sent, returned } = view;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [message, setMessage] = useState('');
  const [startsOn, setStartsOn] = useState(() => dayFromToday(1));
  const [startProblem, setStartProblem] = useState('');
  const [firstDay, lastDay] = [dayFromToday(0), dayFromToday(maxDaysAhead)];
  const send = useMutation({
    mutationFn: () =>
      sendOffer(policyId, revision, {
        carrierId: carrier.id,
        startsOn,
        message: message.trim() || null,
      }),
    onSuccess: async ({ token, offer }) => {
      if (offer) rememberLink(policyId, { sentAt: offer.snapshot.sentAt, token });
      // The policy page has to load the new revision.
      queryClient.removeQueries({ queryKey: ['policy', policyId] });
      await navigate(`/policies/${policyId}/offer`);
    },
    // If only the reply got lost, the page then says that an offer is out.
    onError: () => queryClient.invalidateQueries({ queryKey: reviewKey(policyId, carrier.id) }),
  });
  const sendNow = () => {
    // Empty while the date is incomplete. The server checks it too.
    if (startsOn < firstDay || startsOn > lastDay) {
      setStartProblem(`Choose a day from ${dayText(firstDay)} to ${dayText(lastDay)}.`);
      document.getElementById('starts-on')?.focus();
      return;
    }
    void runOne(() => send.mutateAsync());
  };
  const accepted = quoted.items.filter(({ acceptedBecause }) => acceptedBecause !== null);
  return (
    <section id="ready" tabIndex={-1} className="ready" aria-labelledby="ready-title">
      <h2 id="ready-title" className="aside-title">
        <StatusLabel tone="good">Ready for the client to review and sign</StatusLabel>
      </h2>
      {accepted.length === 0 ? (
        <p>There is no lost or reduced coverage for the client to accept.</p>
      ) : (
        <>
          <p>The client has to accept {plural(accepted.length, 'change')} in writing:</p>
          <ul className="blocks">
            {accepted.map(({ finding: { itemId } }) => (
              <li key={itemId}>
                <a
                  href={`#${itemId}`}
                  onClick={(event) => {
                    jump(event);
                  }}
                >
                  {labelOf(itemId)}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {sent === null && (
        <>
          <div className="send-field">
            <label htmlFor="starts-on">New policy starts</label>
            <TextField
              id="starts-on"
              type="date"
              required
              min={firstDay}
              max={lastDay}
              value={startsOn}
              aria-invalid={startProblem !== ''}
              aria-describedby="starts-on-help"
              onChange={(event) => {
                setStartsOn(event.target.value);
                setStartProblem('');
              }}
            />
            <p id="starts-on-help" className={startProblem ? 'field-error' : 'section-note'}>
              {startProblem ||
                'Today or later, up to 90 days ahead. The client signs for this day.'}
            </p>
          </div>
          {returned && (
            <div className="send-field">
              <label htmlFor="message">Answer to the client (optional)</label>
              <TextArea
                id="message"
                rows={3}
                maxLength={noteLength}
                value={message}
                aria-describedby="message-help"
                onChange={(event) => {
                  setMessage(event.target.value);
                }}
              />
              <p id="message-help" className="section-note">
                They sent {quoteName(returned, carrier.name)} back. The new offer shows them that,
                and what you write here. The same offer can only go out again with an answer.
              </p>
            </div>
          )}
          <Button variant="primary" loading={send.isPending} disabled={isBusy} onClick={sendNow}>
            Send to the client
          </Button>
          <p className="section-note">
            You get a link and a QR code. While the offer is out, nothing about this client can be
            changed.
          </p>
        </>
      )}
      {send.isError && (
        <p className="field-error" role="alert">
          {afterReload(send.error)}
        </p>
      )}
    </section>
  );
}

type ReturnedView = NonNullable<ReviewView['returned']>;

/** The agent may go on with the quote of another carrier than the one that came back. */
const quoteName = ({ carrier }: ReturnedView, shown: string) =>
  carrier === shown ? 'this quote' : `${carrier}’s quote`;

/** What the client said when they last sent an offer back. `from` is the carrier on this page. */
function Returned({ returned, from }: { returned: ReturnedView; from: string }) {
  const { items, note } = returned;
  return (
    <section className="card returned" aria-labelledby="returned">
      <h2 id="returned" className="aside-title">
        The client sent {quoteName(returned, from)} back
      </h2>
      {items.length > 0 && (
        <>
          <p>They do not accept:</p>
          <ul className="blocks">
            {items.map((itemId) => (
              <li key={itemId}>
                <a
                  href={`#${itemId}`}
                  onClick={(event) => {
                    jump(event);
                  }}
                >
                  {labelOf(itemId)}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {note !== null && <blockquote className="typed-text">{note}</blockquote>}
    </section>
  );
}

/** The first open item below the one at the top of the screen. After the last one it starts again. */
const nextBelow = (open: readonly ItemId[]) =>
  open.find((itemId) => (document.getElementById(itemId)?.getBoundingClientRect().top ?? 0) > 60);

/** Goes to an item and gives it the focus, which a plain link to a part of the page does not. */
function jump(event: React.MouseEvent<HTMLAnchorElement>, to = event.currentTarget.hash.slice(1)) {
  event.preventDefault();
  const target = document.getElementById(to);
  target?.scrollIntoView({ block: 'start' });
  (target?.querySelector('h3') ?? target)?.focus({ preventScroll: true });
}

/**
 * Where to go after a decision: to the item itself while it is open, to one that the decision
 * opened again, or else to the next open one in the list. Null when nothing is open.
 */
function nextItem(before: Quoted, after: Quoted, from: ItemId | undefined): ItemId | null {
  const open = openItems(after);
  const openBefore = openItems(before);
  const order = before.items.map(({ finding }) => finding.itemId);
  const position = from ? order.indexOf(from) : -1;
  return (
    open.find((itemId) => itemId === from) ??
    open.find((itemId) => !openBefore.includes(itemId)) ??
    open.find((itemId) => order.indexOf(itemId) > position) ??
    open[0] ??
    null
  );
}

function newsOf(made: Decision, before: Quoted, after: Quoted): string {
  const left = after.blocks.length;
  const price =
    before.premiumCents === after.premiumCents
      ? ''
      : ` The price is now ${dollars(after.premiumCents)} a year.`;
  return `${done(made)}${price} ${left === 0 ? 'Nothing is left to resolve.' : `${left} left to resolve.`}`;
}

function done(made: Decision): string {
  if (made.kind === 'endorsements') {
    return 'undo' in made ? 'Endorsement removed.' : 'Endorsement added.';
  }
  const label = labelOf(made.id);
  if (made.kind === 'acceptances') {
    return 'undo' in made
      ? `${label}: the client is no longer asked to accept this.`
      : `${label}: the client will be asked to accept this.`;
  }
  return 'undo' in made ? `${label}: value removed.` : `${label}: value saved.`;
}
