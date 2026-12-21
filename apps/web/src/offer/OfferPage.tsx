import './offer.css';
import type { ClientOffer } from '@parity/contracts';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { isUnanswered, messageOf } from '../request';
import { useOneAtATime } from '../useOneAtATime';
import { dateTime } from '../wording';
import { Answered } from './Answered';
import { openOffer } from './client-offer';
import type { LostAnswer } from './Lost';
import { isGone, OfferForm } from './OfferForm';
import { forgetEntered, forgetSigned, rememberSigned, wasSigned } from './remembered';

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
  const [lost, setLost] = useState<LostAnswer | null>(null);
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
  const runOne = useOneAtATime();
  const reload = () =>
    void runOne(async () => {
      setIsLoading(true);
      show(await load());
      setIsLoading(false);
    });
  useEffect(() => {
    if (page.name !== 'answered') return;
    const { state, expiresAt } = page.offer;
    forgetEntered();
    if (state === 'signed') rememberSigned(token, expiresAt);
    else forgetSigned();
  }, [page, token]);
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
    return (
      <Problem
        error={page.error}
        wasSignedHere={wasSigned(token)}
        isLoading={isLoading}
        onRetry={reload}
      />
    );
  }
  const { offer } = page;
  return (
    <>
      {page.name === 'open' ? (
        <OfferForm
          token={token}
          offer={offer}
          onAnswered={(answered, lostAnswer) => {
            setLost(lostAnswer);
            show(pageOf(answered));
          }}
          onGone={(error) => {
            show({ name: 'failed', error });
          }}
        />
      ) : (
        <Answered offer={offer} lost={lost} isLoading={isLoading} onReload={reload} />
      )}
      <p className="meta offer-demo">
        This is a demo. The offer and your answer are deleted on{' '}
        {dateTime.format(new Date(offer.expiresAt))}.
      </p>
    </>
  );
}

const goneText =
  'It may be incomplete, withdrawn or expired. Open the link from your agent again, or ask them for a new one.';
const withdrawnText =
  'It was taken back after it was signed. Nothing is signed now, and your current policy stays as it is. Your agent can tell you why and send you a new link.';
const failedText = (error: unknown) =>
  isUnanswered(error) ? 'There was no connection. Nothing is lost.' : messageOf(error);

interface ProblemProps {
  error: unknown;
  /** This tab showed the offer as signed before. */
  wasSignedHere: boolean;
  isLoading: boolean;
  onRetry: () => void;
}

function Problem({ error, wasSignedHere, isLoading, onRetry }: ProblemProps) {
  // Trying again cannot help a link that does not work.
  const isFinal = isGone(error);
  let title = 'Your offer did not load';
  let text = failedText(error);
  if (isFinal) {
    title = wasSignedHere ? 'This offer was withdrawn' : 'This link does not work';
    text = wasSignedHere ? withdrawnText : goneText;
  }
  return (
    <section className="offer-problem">
      <title>{`${title} | Parity`}</title>
      <h1 className="page-title" tabIndex={-1}>
        {title}
      </h1>
      <p role="alert">{text}</p>
      {!isFinal && (
        <button type="button" className="button" aria-disabled={isLoading} onClick={onRetry}>
          {isLoading ? 'Loading…' : 'Try again'}
        </button>
      )}
    </section>
  );
}
