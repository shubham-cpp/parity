import type { ReviewItem, ReviewView } from '@parity/contracts';
import { catalogue, type ItemId } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { decide, getReview, messageOf, RequestError, sessionEnded, type Decision } from '../api';
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { allSaved } from './drafts';
import { FindingCard } from './FindingCard';
import { LoadProblem } from './LoadProblem';
import { NoQuote } from './NoQuote';
import { alwaysFresh } from './queries';
import { Steps } from './Steps';
import { changeText, describe, differenceText, dollars, plural, resultText } from './wording';

const reviewKey = (policyId: string, carrierId: string) => ['review', policyId, carrierId];

export function ReviewPage() {
  const { id = '', carrierId = '' } = useParams();
  const review = useQuery({
    queryKey: reviewKey(id, carrierId),
    queryFn: async (context) => {
      await allSaved();
      return getReview(id, carrierId, context);
    },
    ...alwaysFresh,
  });
  if (review.isPending) return <PageLoading />;
  if (!review.data || sessionEnded(review.error)) {
    return <LoadProblem what="quote" policyId={id} query={review} />;
  }
  const { data } = review;
  const { carrier, title, result } = data;
  return (
    <>
      <title>{`${carrier.name}’s quote for ${title} | Parity`}</title>
      <Steps policyId={id} current="review" />
      <header className="page-head">
        <p className="case-name">{title}</p>
        <PageTitle className="page-title">{carrier.name}’s quote</PageTitle>
      </header>
      {result.status === 'quoted' ? (
        <Review key={`${id}/${carrierId}`} view={data} quoted={result} />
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

function Review({ view, quoted }: { view: ReviewView; quoted: Quoted }) {
  const { policyId, carrier } = view;
  const queryClient = useQueryClient();
  const key = reviewKey(policyId, carrier.id);
  const open = openItems(quoted);
  const [news, setNews] = useState('');
  /** The element to go to once it is on the page. */
  const goTo = useRef<string | null>(null);

  const decision = useMutation({
    mutationFn: ({ made }: Made) => decide(policyId, carrier.id, made),
    // One after the other, so that an old reply never replaces a newer one.
    scope: { id: key.join('/') },
    onSuccess: async (updated, { made, itemId }) => {
      // A reload that started earlier would bring the old state back.
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, updated);
      if (updated.result.status !== 'quoted') return;
      goTo.current = nextItem(quoted, updated.result, itemId) ?? 'ready';
      setNews(newsOf(made, quoted, updated.result));
    },
    onError: (error) => {
      // The page shows something that is no longer true, or the demo has ended.
      if (error instanceof RequestError && error.status !== 0) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });

  // After every render, because the new state can arrive one render later than the reply.
  useEffect(() => {
    const target = goTo.current && document.getElementById(goTo.current);
    if (!target) return;
    goTo.current = null;
    target.scrollIntoView({ block: 'start' });
    (target.querySelector('h3') ?? target).focus({ preventScroll: true });
  });

  const different = quoted.items.filter((item) => !isUnchanged(item));
  const unchanged = quoted.items.filter(isUnchanged);
  const { made, itemId: madeFor } = decision.variables ?? {};
  const pending = decision.isPending ? made : undefined;
  const error = decision.isError ? messageOf(decision.error) : undefined;

  return (
    <>
      <p className="visually-hidden" role="status">
        {news}
      </p>
      <div className="review">
        <aside className="review-aside" aria-label="This quote">
          <p className="quote-price">
            <strong>{dollars(quoted.premiumCents)}</strong> a year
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
                      size="small"
                      aria-label={`Remove: ${label}`}
                      loading={pending?.id === id}
                      onClick={() => {
                        decision.mutate({ made: { kind: 'endorsements', id, undo: true } });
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
            <Ready quoted={quoted} />
          ) : (
            <section aria-labelledby="blocks">
              <h2 id="blocks" className="aside-title">
                {plural(quoted.blocks.length, 'thing')} to resolve before the client can sign
              </h2>
              <ul className="blocks">
                {quoted.blocks.map((block) =>
                  'itemId' in block ? (
                    <li key={block.itemId}>
                      <a href={`#${block.itemId}`} onClick={jump}>
                        {catalogue[block.itemId].label}
                      </a>{' '}
                      {block.rule === 'value_unclear' ? 'needs a value' : 'is worse than today'}
                    </li>
                  ) : (
                    <li key={block.rule}>The price of this quote is not valid.</li>
                  ),
                )}
              </ul>
            </section>
          )}
        </aside>

        <div className="review-main">
          <section aria-labelledby="differences">
            <h2 id="differences" className="section-title">
              {different.length === 0
                ? 'No item differs from today'
                : `${plural(different.length, 'difference')}, most serious first`}
            </h2>
            {different.length > 0 && (
              <p className="section-note">
                The reasons are worded for the client, so “you” is them.
              </p>
            )}
            <ul className="findings">
              {different.map((item) => (
                <FindingCard
                  key={item.finding.itemId}
                  item={item}
                  policyId={policyId}
                  carrierName={carrier.name}
                  isOpen={open.includes(item.finding.itemId)}
                  pending={pending}
                  error={madeFor === item.finding.itemId ? error : undefined}
                  onDecide={(made) =>
                    decision.mutateAsync({ made, itemId: item.finding.itemId }).then(
                      () => true,
                      () => false,
                    )
                  }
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
                    <strong>{catalogue[itemId].label}</strong>
                    <span>
                      {result === 'same'
                        ? `${describe(itemId, quote)}, as today`
                        : `${resultText[result].label}: ${changeText(itemId, current, quote)}. ${reason}`}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>

      {/* On a phone the summary is out of sight while the agent works down the list. */}
      <div className="review-bar">
        <p>
          <strong>{dollars(quoted.premiumCents)}</strong> a year
          <span>{open.length === 0 ? 'Nothing left to resolve' : `${open.length} to resolve`}</span>
        </p>
        <a href={`#${open[0] ?? 'ready'}`} onClick={jump}>
          {open.length === 0 ? 'Show summary' : 'Next one'}
        </a>
      </div>
    </>
  );
}

function unchangedText(items: readonly ReviewItem[]): string {
  const same = items.filter(({ finding }) => finding.result === 'same').length;
  const rest = items.length - same;
  return [
    same > 0 && `${plural(same, 'item')} without a difference`,
    rest > 0 && `${plural(rest, 'item')} that ${rest === 1 ? 'does' : 'do'} not apply`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** What the client will see next. Sending it to them is a later step. */
function Ready({ quoted }: { quoted: Quoted }) {
  const accepted = quoted.items.filter(
    ({ finding, acceptance }) =>
      acceptance && (finding.result === 'lost' || finding.result === 'reduced'),
  );
  return (
    <section id="ready" tabIndex={-1} className="ready" aria-labelledby="ready-title">
      <h2 id="ready-title" className="aside-title">
        <StatusLabel tone="good">Ready for the client to review and sign</StatusLabel>
      </h2>
      {accepted.length === 0 ? (
        <p>There is no lost or reduced cover for the client to accept.</p>
      ) : (
        <>
          <p>The client has to accept {plural(accepted.length, 'loss', 'losses')} in writing:</p>
          <ul className="blocks">
            {accepted.map(({ finding: { itemId } }) => (
              <li key={itemId}>
                <a href={`#${itemId}`} onClick={jump}>
                  {catalogue[itemId].label}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="section-note">Sending it to the client is not available yet.</p>
    </section>
  );
}

/** Goes to an item and gives it the focus, which a plain link to a part of the page does not. */
function jump(event: React.MouseEvent<HTMLAnchorElement>) {
  event.preventDefault();
  const target = document.getElementById(event.currentTarget.hash.slice(1));
  target?.scrollIntoView({ block: 'start' });
  (target?.querySelector('h3') ?? target)?.focus({ preventScroll: true });
}

/**
 * Where to go after a decision: to the item itself while it is open, to one that the decision opened
 * again, or else to the next open one in the list. Null when nothing is open.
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
  if (made.kind === 'endorsements')
    return 'undo' in made ? 'Endorsement removed.' : 'Endorsement added.';
  const { label } = catalogue[made.id];
  if (made.kind === 'acceptances') {
    return 'undo' in made
      ? `${label}: the client is no longer asked to accept this.`
      : `${label}: the client will be asked to accept this.`;
  }
  return 'undo' in made ? `${label}: value removed.` : `${label}: value saved.`;
}
