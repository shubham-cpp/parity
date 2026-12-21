import type { Counts, QuotesView, QuoteSummary } from '@parity/contracts';
import { itemIds, labelOf } from '@parity/coverage';
import type { Finding } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { getQuotes, sessionEnded } from '../api';
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { AgentStrip } from './AgentStrip';
import { LoadProblem } from './LoadProblem';
import { LockedNote } from './Locked';
import { NoQuote } from './NoQuote';
import { PreparedNote } from './PreparedNote';
import { alwaysFresh } from './queries';
import { Steps } from './Steps';
import {
  describe,
  differenceText,
  dollars,
  listOf,
  materialityText,
  plural,
  quoteText,
  resultLabel,
  resultTone,
} from './wording';

export function QuotesPage() {
  const { id = '' } = useParams();
  const quotes = useQuery({
    queryKey: ['quotes', id],
    queryFn: (context) => getQuotes(id, context),
    ...alwaysFresh,
  });
  if (quotes.data && !sessionEnded(quotes.error)) {
    return <Quotes view={quotes.data} onRetry={() => void quotes.refetch()} />;
  }
  if (quotes.isPending) return <PageLoading />;
  return <LoadProblem what="list of quotes" policyId={id} query={quotes} />;
}

function titleOf(quoted: number, isWaiting: boolean) {
  if (quoted > 0) return `${plural(quoted, 'quote')} beside today’s policy`;
  return isWaiting ? 'No quotes yet: some answers are missing' : 'No carrier gives a quote';
}

function Quotes({ view, onRetry }: { view: QuotesView; onRetry: () => void }) {
  const { policyId, title, sent, prepared, currentPremiumCents, quotes } = view;
  const quoted = quotes.filter(({ result }) => result.status === 'quoted').length;
  const isWaiting = quotes.some(({ result }) => result.status === 'incomplete');
  return (
    <>
      <title>{`Quotes for ${title} | Parity`}</title>
      <Steps policyId={policyId} current="quotes" sent={sent} isWaiting={isWaiting} />
      <header className="page-head">
        <p className="case-name">{title}</p>
        <PageTitle className="page-title">{titleOf(quoted, isWaiting)}</PageTitle>
        <p className="lede">
          {currentPremiumCents === null ? (
            <>
              <Link to={`/policies/${policyId}/questions#current_premium`}>
                Enter what the client pays now
              </Link>{' '}
              to see how much each price differs.
            </>
          ) : (
            <>
              The client pays <strong>{dollars(currentPremiumCents)}</strong> a year today.
            </>
          )}{' '}
          Carriers are listed in alphabetical order, not by price. Open a quote to see every
          difference and deal with it.
        </p>
        <PreparedNote policyId={policyId} prepared={prepared} />
        <LockedNote policyId={policyId} sent={sent} />
      </header>
      <ul className="quotes">
        {quotes.map((quote) => (
          <li key={quote.carrier.id} className="quote">
            <h2 className="quote-carrier">{quote.carrier.name}</h2>
            {quote.result.status === 'quoted' ? (
              <QuoteCard policyId={policyId} carrier={quote.carrier} result={quote.result} />
            ) : (
              <NoQuote policyId={policyId} result={quote.result} onRetry={onRetry} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** In the order of the counts in a reply. */
const countKinds = ['lost', 'reduced', 'unclear', 'improved', 'gained'] as const;

const countLabels: Record<keyof Counts, string> = {
  lost: 'lost',
  reduced: 'reduced',
  unclear: 'unclear',
  improved: 'better',
  gained: 'new',
};

/** The open item that matters most, with both values, so that a low price does not hide it. */
function Worst({ finding, restoreCents }: { finding: Finding; restoreCents: number | null }) {
  const { itemId, result, materiality, current, quote } = finding;
  return (
    <div className="worst">
      <h3>
        {labelOf(itemId)}{' '}
        <span className={`quote-result worst-${result}`}>{resultLabel(itemId, result)}</span>
      </h3>
      <p className="worst-values">
        {current.status === 'unknown' ? 'Not known' : describe(itemId, current)}{' '}
        <span aria-hidden>→</span>
        <span className="visually-hidden">today, in this quote</span> {quoteText(itemId, quote)}
      </p>
      <p>
        {materialityText[materiality]}.
        {restoreCents !== null && <> Restore for {dollars(restoreCents)} a year.</>}
      </p>
    </div>
  );
}

interface CardProps {
  policyId: string;
  carrier: QuoteSummary['carrier'];
  result: Extract<QuoteSummary['result'], { status: 'quoted' }>;
}

function QuoteCard({ policyId, carrier, result }: CardProps) {
  const { premiumCents, differenceCents, counts, problems, worstOpen, endorsements, open } = result;
  const worst = problems.find(({ itemId }) => itemId === worstOpen?.itemId);
  const others = problems.filter((finding) => finding !== worst);
  const kinds = countKinds.map((kind) => [kind, counts[kind]] as const);
  const different = kinds.reduce((sum, [, count]) => sum + count, 0);
  return (
    <>
      <p className="quote-price meta">
        <strong className="price">{dollars(premiumCents)}</strong> a year
        {differenceCents !== null && (
          <span className="quote-difference">{differenceText(differenceCents)}</span>
        )}
      </p>
      <div>
        <AgentStrip counts={counts} total={itemIds.length} problems={problems} />
        <ul className="quote-counts">
          {kinds.map(
            ([kind, count]) =>
              count > 0 && (
                <li key={kind}>
                  <StatusLabel tone={resultTone[kind]}>
                    {count} {countLabels[kind]}
                  </StatusLabel>
                </li>
              ),
          )}
        </ul>
        <p className="meta">
          {different} of {itemIds.length} items {different === 1 ? 'differs' : 'differ'} from today
        </p>
      </div>
      <div className="quote-problems">
        {worst && worstOpen && <Worst finding={worst} restoreCents={worstOpen.restoreCents} />}
        {others.length > 0 && (
          <>
            <h3>{worst ? 'Also worse or unclear' : 'Worse or unclear, and resolved'}</h3>
            <ul>
              {others.map(({ itemId, result: itemResult }) => (
                <li key={itemId}>
                  {labelOf(itemId)}{' '}
                  <span className="quote-result">{resultLabel(itemId, itemResult)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {problems.length === 0 && <p>Nothing is lost, reduced or unclear.</p>}
        {endorsements.length > 0 && (
          <p className="quote-added">You added: {listOf(endorsements)}</p>
        )}
      </div>
      <div className="quote-end">
        <StatusLabel tone={open === 0 ? 'good' : 'plain'}>
          {open === 0 ? 'Ready for the client to review' : `${plural(open, 'item')} to resolve`}
        </StatusLabel>
        <Link to={`/policies/${policyId}/quotes/${carrier.id}`} className="button">
          Open {carrier.name}’s quote
        </Link>
      </div>
    </>
  );
}
