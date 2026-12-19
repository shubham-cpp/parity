import type { Counts, QuotesView, QuoteSummary } from '@parity/contracts';
import { catalogue, itemIds } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { getQuotes, sessionEnded } from '../api';
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { CoverStrip } from './CoverStrip';
import { allSaved } from './drafts';
import { LoadProblem } from './LoadProblem';
import { NoQuote } from './NoQuote';
import { alwaysFresh } from './queries';
import { Steps } from './Steps';
import { changeText, differenceText, dollars, listOf, plural, resultLabel } from './wording';

export function QuotesPage() {
  const { id = '' } = useParams();
  const quotes = useQuery({
    queryKey: ['quotes', id],
    queryFn: async (context) => {
      await allSaved();
      return getQuotes(id, context);
    },
    ...alwaysFresh,
  });
  if (quotes.data && !sessionEnded(quotes.error)) {
    return <Quotes view={quotes.data} onRetry={() => void quotes.refetch()} />;
  }
  if (quotes.isPending) return <PageLoading />;
  return <LoadProblem what="list of quotes" policyId={id} query={quotes} />;
}

function Quotes({ view, onRetry }: { view: QuotesView; onRetry: () => void }) {
  const { policyId, title, currentPremiumCents, quotes } = view;
  const quoted = quotes.filter(({ result }) => result.status === 'quoted').length;
  return (
    <>
      <title>{`Quotes for ${title} | Parity`}</title>
      <Steps policyId={policyId} current="quotes" />
      <header className="page-head">
        <p className="case-name">{title}</p>
        <PageTitle className="page-title">
          {quoted === 0
            ? 'No carrier can give a quote'
            : `${plural(quoted, 'quote')} beside today’s policy`}
        </PageTitle>
        <p className="page-lede">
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
          Carriers are listed by name. Open a quote to see every difference and deal with it.
        </p>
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

const countLabels: Record<keyof Counts, string> = {
  lost: 'lost',
  reduced: 'reduced',
  unclear: 'unclear',
  improved: 'better',
  gained: 'new',
};

interface CardProps {
  policyId: string;
  carrier: QuoteSummary['carrier'];
  result: Extract<QuoteSummary['result'], { status: 'quoted' }>;
}

function QuoteCard({ policyId, carrier, result }: CardProps) {
  const { premiumCents, differenceCents, counts, problems, endorsements, open } = result;
  const kinds = Object.entries(counts) as [keyof Counts, number][];
  const different = kinds.reduce((sum, [, count]) => sum + count, 0);
  return (
    <>
      <p className="quote-price">
        <strong>{dollars(premiumCents)}</strong> a year
        {differenceCents !== null && (
          <span className="quote-difference">{differenceText(differenceCents)}</span>
        )}
      </p>
      <div>
        <CoverStrip counts={counts} total={itemIds.length} />
        <p className="quote-different">
          {different} of {itemIds.length} items differ from today
        </p>
        <ul className="quote-counts">
          {kinds.map(([kind, count]) => (
            <li key={kind} className={count === 0 ? 'quote-count-none' : undefined}>
              <strong>{count}</strong> {countLabels[kind]}
            </li>
          ))}
        </ul>
      </div>
      <div className="quote-problems">
        <h3>Lost, reduced or unclear</h3>
        {problems.length === 0 ? (
          <p>No item in this quote.</p>
        ) : (
          <ul>
            {problems.map(({ itemId, result, current, quote }) => (
              <li key={itemId}>
                <span className="quote-item">{catalogue[itemId].label}</span>
                <span className="quote-values">
                  {resultLabel(itemId, result)}. {changeText(itemId, current, quote)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {endorsements.length > 0 && (
          <p className="quote-added">You added: {listOf(endorsements)}</p>
        )}
      </div>
      <div className="quote-end">
        <StatusLabel tone={open === 0 ? 'good' : 'unknown'}>
          {open === 0 ? 'Ready for the client to review' : `${plural(open, 'item')} to resolve`}
        </StatusLabel>
        <Link to={`/policies/${policyId}/quotes/${carrier.id}`} className="quote-open">
          Open {carrier.name}’s quote
        </Link>
      </div>
    </>
  );
}
