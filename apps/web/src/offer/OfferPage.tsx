import './offer.css';
import type { ClientOffer } from '@parity/contracts';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dateTime } from '../wording';
import { isUnanswered, messageOf, RequestError } from '../request';
import { Answered } from './Answered';
import { openOffer } from './client-offer';
import { OfferForm } from './OfferForm';

type Page =
  | { name: 'loading' }
  | { name: 'failed'; error: unknown }
  | { name: 'open' | 'answered'; offer: ClientOffer };

const pageOf = (offer: ClientOffer): Page => ({
  name: offer.state === 'sent' || offer.state === 'opened' ? 'open' : 'answered',
  offer,
});

/** Everything that the client sees, from the first look at the offer to the confirmation. */
export function OfferPage({ token }: { token: string }) {
  const [page, setPage] = useState<Page>({ name: 'loading' });
  const [isLoading, setIsLoading] = useState(false);
  /** The heading takes the focus when the client's own action changed the page. */
  const moved = useRef(false);

  const load = useCallback(
    () => openOffer(token).then(pageOf, (error: unknown): Page => ({ name: 'failed', error })),
    [token],
  );
  useEffect(() => void load().then(setPage), [load]);

  const show = (next: Page) => {
    moved.current = true;
    setPage(next);
  };
  const reload = async () => {
    if (isLoading) return;
    setIsLoading(true);
    show(await load());
    setIsLoading(false);
  };
  // Together with the new page, so that the focus is never nowhere.
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    window.scrollTo(0, 0);
    document.querySelector('h1')?.focus({ preventScroll: true });
  }, [page]);

  if (page.name === 'loading') {
    return (
      <p className="page-loading" role="status">
        Loading your offer…
      </p>
    );
  }
  if (page.name === 'failed') {
    return <Problem error={page.error} isLoading={isLoading} onRetry={() => void reload()} />;
  }
  const { offer } = page;
  return (
    <>
      {page.name === 'open' ? (
        <OfferForm
          token={token}
          offer={offer}
          onAnswered={(answered) => {
            show(pageOf(answered));
          }}
          onGone={(error) => {
            show({ name: 'failed', error });
          }}
        />
      ) : (
        <Answered offer={offer} isLoading={isLoading} onReload={() => void reload()} />
      )}
      <p className="offer-demo">
        This is a demo. The offer and your answer are deleted on{' '}
        {dateTime.format(new Date(offer.expiresAt))}.
      </p>
    </>
  );
}

interface ProblemProps {
  error: unknown;
  isLoading: boolean;
  onRetry: () => void;
}

function Problem({ error, isLoading, onRetry }: ProblemProps) {
  // Trying again cannot help a link that does not work.
  const isFinal = error instanceof RequestError && error.status === 404;
  return (
    <section className="offer-problem">
      <title>{isFinal ? 'This link does not work | Parity' : 'Not loaded | Parity'}</title>
      <h1 className="page-title" tabIndex={-1}>
        {isFinal ? 'This link does not work' : 'Your offer did not load'}
      </h1>
      <p role="alert">
        {isFinal
          ? 'It may be incomplete, withdrawn or expired. Please ask your agent for a new one.'
          : isUnanswered(error)
            ? 'There was no connection. Nothing is lost.'
            : messageOf(error)}
      </p>
      {!isFinal && (
        <button type="button" className="button" aria-disabled={isLoading} onClick={onRetry}>
          {isLoading ? 'Loading…' : 'Try again'}
        </button>
      )}
    </section>
  );
}
