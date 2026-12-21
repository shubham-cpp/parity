import type { Offer, OfferState, OfferView } from '@parity/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { bindOffer, getOffer, isUnanswered, messageOf, sessionEnded, takeBackOffer } from '../api';
import { FreshDemo } from '../FreshDemo';
import { Icon } from '../Icon';
import { OfferRecord } from '../OfferRecord';
import { PageLoading, PageMessage } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { useOneAtATime } from '../useOneAtATime';
import { Button } from './controls';
import { useFocusReturn } from './focus-return';
import { LoadProblem } from './LoadProblem';
import { linkOf } from './offer-link';
import { alwaysFresh } from './queries';
import { SharePanel } from './SharePanel';
import { Steps } from './Steps';
import { afterReload, dateTime, dayText, dollars, listOf } from './wording';

/** How often to ask whether the client did something. */
const ASK_AGAIN_MS = 5_000;

/** What the agent tried last and did not hear a yes to. */
type Failure = { step: 'take back' | 'bind'; error: Error } | null;

export function OfferPage() {
  const { id = '' } = useParams();
  /** Kept here, because the offer that it is about can be gone afterwards. */
  const [failure, setFailure] = useState<Failure>(null);
  const query = useQuery({
    queryKey: ['offer', id],
    queryFn: (context) => getOffer(id, context),
    ...alwaysFresh,
    // Only while the client has something to do. It also stops while the page is hidden.
    refetchInterval: ({ state: { data } }) =>
      (data?.offer?.state === 'sent' || data?.offer?.state === 'opened') && ASK_AGAIN_MS,
  });
  if (query.isPending) return <PageLoading />;
  if (!query.data || sessionEnded(query.error)) {
    return <LoadProblem what="offer" policyId={id} query={query} />;
  }
  const { data } = query;
  if (!data.offer && data.sent) {
    return (
      <Outdated view={data} state={data.sent.state} failure={failure} onFailure={setFailure} />
    );
  }
  if (!data.offer) {
    const isTakenBackAnyway = failure?.step === 'take back' && isUnanswered(failure.error);
    return (
      <PageMessage title="No offer is out with this client">
        {failure && (
          <p>
            {isTakenBackAnyway
              ? 'The connection was lost for a moment, but the offer was taken back.'
              : afterReload(failure.error)}
          </p>
        )}
        <p>
          When a quote is ready, you can send it from its review.{' '}
          <Link to={`/policies/${id}/quotes`}>See the quotes</Link>.
        </p>
      </PageMessage>
    );
  }
  return (
    <OfferOut
      view={data}
      offer={data.offer}
      staleSince={query.isRefetchError ? query.dataUpdatedAt : null}
      failure={failure}
      onFailure={setFailure}
    />
  );
}

const titles: Record<OfferState, string> = {
  sent: 'Sent to the client',
  opened: 'The link was opened', // nobody knows by whom: the agent can open it too
  signed: 'The client signed',
  sent_back: 'The client sent it back',
  bound: 'The policy is bound',
};

interface Props {
  view: OfferView;
  offer: Offer;
  /** When this was loaded, if loading it again has failed since. */
  staleSince: number | null;
  failure: Failure;
  onFailure: (failure: Failure) => void;
}

/** What the agent can do with an offer. `backTo` is where they go on after taking it back. */
function useSteps(
  { policyId, revision }: OfferView,
  backTo: string,
  onFailure: Props['onFailure'],
) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const key = ['offer', policyId];
  // Whatever the server refused or did without us hearing of it, the page then shows what is stored.
  const follow = (step: NonNullable<Failure>['step']) => ({
    onMutate: () => {
      onFailure(null);
    },
    onSuccess: async (updated: OfferView) => {
      await queryClient.cancelQueries({ queryKey: key });
      // The policy page has to load the new revision.
      queryClient.removeQueries({ queryKey: ['policy', policyId] });
      if (updated.offer) queryClient.setQueryData(key, updated);
      else await navigate(`/policies/${policyId}${backTo}`);
    },
    onError: async (error: Error) => {
      await queryClient.invalidateQueries({ queryKey: key });
      onFailure({ step, error });
    },
  });
  const takeBack = useMutation({
    mutationFn: () => takeBackOffer(policyId, revision),
    ...follow('take back'),
  });
  const bind = useMutation({ mutationFn: () => bindOffer(policyId, revision), ...follow('bind') });
  // Only one of the two at a time.
  const runOne = useOneAtATime();
  return {
    takeBack: {
      isPending: takeBack.isPending,
      run: () => void runOne(() => takeBack.mutateAsync()),
    },
    bind: { isPending: bind.isPending, run: () => void runOne(() => bind.mutateAsync()) },
  };
}

type OutdatedProps = Pick<Props, 'view' | 'failure' | 'onFailure'> & { state: OfferState };

/** Another release stored this offer in another format, so nothing of it can be shown. */
function Outdated({ view, state, failure, onFailure }: OutdatedProps) {
  const { policyId, title, sent } = view;
  const { takeBack } = useSteps(view, '/quotes', onFailure);
  const isBound = state === 'bound';
  const heading = isBound ? titles.bound : 'This offer can no longer be used';
  return (
    <>
      <title>{`${heading}: ${title} | Parity`}</title>
      <Steps policyId={policyId} current="offer" sent={sent} needsAnswers={view.needsAnswers} />
      <header className="page-head">
        <p className="case-name">{title}</p>
        <PageTitle className="page-title">{heading}</PageTitle>
        <p className="lede">
          {isBound
            ? 'Parity was updated after that, so the confirmation can no longer be shown.'
            : 'Parity was updated after you sent it. The client’s link does not work any more, and nothing can be signed or bound. Take the offer back, then send it again.'}
        </p>
      </header>
      {failure && (
        <p className="field-error offer-page-error" role="alert">
          {afterReload(failure.error)}
        </p>
      )}
      {isBound ? (
        <Finished />
      ) : (
        <TakeBack
          state={state}
          isPending={takeBack.isPending}
          isBusy={takeBack.isPending}
          onTakeBack={takeBack.run}
        />
      )}
    </>
  );
}

function OfferOut({ view, offer, staleSince, failure, onFailure }: Props) {
  const { policyId, title, sent } = view;
  const { snapshot, state, signature, bound } = offer;
  const { carrier } = snapshot;
  const { takeBack, bind } = useSteps(view, `/quotes/${carrier.id}`, onFailure);
  const isBusy = takeBack.isPending || bind.isPending;
  const error = failure && !bound && (staleSince === null ? afterReload : messageOf)(failure.error);
  const isBoundAnyway = bound && failure?.step === 'bind' && isUnanswered(failure.error);

  // What the agent was on goes away when the state changes, so the focus goes to what is new.
  const shown = useRef(state);
  useEffect(() => {
    if (shown.current === state) return;
    shown.current = state;
    if (document.activeElement === document.body) document.querySelector('h1')?.focus();
  }, [state]);

  const link = linkOf(policyId, snapshot.sentAt);
  const isWaiting = state === 'sent' || state === 'opened';
  const takeBackButton = (
    <TakeBack
      state={state}
      isPending={takeBack.isPending}
      isBusy={isBusy}
      onTakeBack={takeBack.run}
    />
  );
  return (
    <>
      <title>{`${titles[state]}: ${title} | Parity`}</title>
      <Steps policyId={policyId} current="offer" sent={sent} needsAnswers={view.needsAnswers} />
      <header className="page-head">
        <p className="case-name">{title}</p>
        <PageTitle className="page-title">{titles[state]}</PageTitle>
        <p className="lede">
          {carrier.name} for <strong>{dollars(snapshot.premiumCents)}</strong> a year, starting on{' '}
          {dayText(snapshot.startsOn)}. {isWaiting && 'This page updates by itself.'}
        </p>
      </header>
      <p className="visually-hidden" role="status">
        {titles[state]}
      </p>
      {isBoundAnyway && (
        <p role="alert">The connection was lost for a moment, but the policy was bound.</p>
      )}
      {error && (
        <p className="field-error offer-page-error" role="alert">
          {error}
        </p>
      )}
      <div role="status">
        {staleSince !== null && (
          <p className="field-error offer-page-error">
            The newest state could not be loaded. This is how it was at{' '}
            {dateTime.format(staleSince)}.{' '}
            {isWaiting ? 'The page tries again by itself.' : 'Load the page again.'}
          </p>
        )}
      </div>

      <div className="offer-page">
        <div className="offer-page-main">
          {isWaiting && <SharePanel link={link} />}
          {offer.sentBack && (
            <SentBack snapshot={snapshot} sentBack={offer.sentBack}>
              {takeBackButton}
            </SentBack>
          )}
          {!bound && !offer.sentBack && (
            <BindPanel offer={offer} isBinding={bind.isPending} isBusy={isBusy} onBind={bind.run} />
          )}
          {bound && signature && (
            <>
              <Finished />
              <OfferRecord snapshot={snapshot} signature={signature} bound={bound} />
            </>
          )}
        </div>
        <aside className="card offer-page-aside" aria-label="This offer">
          <Progress offer={offer} />
          {!bound && (
            <>
              <p>
                <Link to={`/policies/${policyId}/quotes/${carrier.id}`}>
                  See the review you sent
                </Link>
              </p>
              {!offer.sentBack && takeBackButton}
            </>
          )}
          <p className="section-note">
            This is a demo. The offer{signature && ', the signature'}
            {bound && ', the policy'} and everything else is deleted on{' '}
            {dateTime.format(new Date(view.expiresAt))}.
          </p>
        </aside>
      </div>
    </>
  );
}

/** The demo is over, and can be run again. */
function Finished() {
  return (
    <section className="card finished" aria-labelledby="finished">
      <h2 id="finished" className="aside-title">
        That is the whole demo
      </h2>
      <p>Nothing about this client can be changed any more. You can run it again from the start.</p>
      <FreshDemo />
    </section>
  );
}

function answerStep({ sentBack, signature }: Offer) {
  if (sentBack) return { label: 'Sent back', at: sentBack.at };
  if (signature) return { label: `Signed as ${signature.name}`, at: signature.at };
  return { label: 'Not signed yet', at: null };
}

/** What happened so far, and what is next. */
function Progress({ offer }: { offer: Offer }) {
  const { snapshot, state, openedAt, bound } = offer;
  const steps = [
    { label: 'Sent', at: snapshot.sentAt },
    { label: openedAt ? 'Link opened' : 'Link not opened yet', at: openedAt },
    answerStep(offer),
    ...(state === 'sent_back'
      ? []
      : [{ label: bound ? 'Bound' : 'Not bound yet', at: bound?.at ?? null }]),
  ];
  return (
    <section aria-labelledby="progress">
      <h2 id="progress" className="aside-title">
        Progress
      </h2>
      <ol className="offer-progress">
        {steps.map(({ label, at }) => (
          <li key={label} className={at ? 'offer-progress-done' : undefined}>
            {at && <Icon name="ok" />}
            <span>{label}</span>
            {at && <time dateTime={at}>{dateTime.format(new Date(at))}</time>}
          </li>
        ))}
      </ol>
    </section>
  );
}

interface SentBackProps {
  snapshot: Offer['snapshot'];
  sentBack: NonNullable<Offer['sentBack']>;
  /** What the agent can do about it. */
  children: ReactNode;
}

function SentBack({ snapshot, sentBack: { items, note }, children }: SentBackProps) {
  const refused = snapshot.items.filter(({ finding }) => items.includes(finding.itemId));
  return (
    <section className="card returned" aria-labelledby="sent-back">
      <h2 id="sent-back">What the client says</h2>
      {refused.length > 0 && (
        <p>
          They do not accept: <strong>{listOf(refused.map(({ words }) => words.label))}</strong>.
        </p>
      )}
      {note !== null && <blockquote className="typed-text">{note}</blockquote>}
      <p>Take the offer back to change it. You can then send a new one.</p>
      <div>{children}</div>
    </section>
  );
}

interface BindProps {
  offer: Offer;
  isBinding: boolean;
  isBusy: boolean;
  onBind: () => void;
}

/** What stops the binding, or the last step. */
function BindPanel({ offer: { snapshot, blocks }, isBinding, isBusy, onBind }: BindProps) {
  const { carrier, premiumCents } = snapshot;
  const reasons: Record<(typeof blocks)[number], string> = {
    not_signed: 'The client has not signed yet.',
    start_passed: `The policy was to start on ${dayText(snapshot.startsOn)}, and that day is over. Take the offer back and send it again with a later day.`,
    quote_changed: `${carrier.name}’s quote is no longer the one you sent, so this offer cannot be bound. Take it back, check the quote and send it again.`,
  };
  if (blocks.length > 0) {
    return (
      <section aria-labelledby="blocked" className="card">
        <h2 id="blocked">What still blocks binding</h2>
        <ul className="blocks">
          {blocks.map((block) => (
            <li key={block}>{reasons[block]}</li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section className="card bind" aria-labelledby="bind">
      <h2 id="bind">Pay and bind</h2>
      <p>
        <strong>Demo payment: no money moves.</strong> In a real product the client would pay{' '}
        {dollars(premiumCents)} here. There is nothing to fill in.
      </p>
      <p>
        Binding checks once more that the quote is exactly what the client signed. It cannot be
        undone.
      </p>
      <Button
        variant="primary"
        loading={isBinding}
        disabled={isBusy && !isBinding}
        onClick={onBind}
      >
        Pay and bind (demo)
      </Button>
    </section>
  );
}

interface TakeBackProps {
  state: OfferState;
  isPending: boolean;
  isBusy: boolean;
  onTakeBack: () => void;
}

/** Says what is lost before it does it. */
function TakeBack({ state, isPending, isBusy, onTakeBack }: TakeBackProps) {
  const [isAsking, setIsAsking] = useState(false);
  const opener = useFocusReturn(isAsking);
  if (!isAsking) {
    return (
      <Button
        ref={opener}
        disabled={isBusy}
        onClick={() => {
          setIsAsking(true);
        }}
      >
        Take the offer back
      </Button>
    );
  }
  return (
    <div className="take-back" role="group" aria-labelledby="take-back">
      <p id="take-back">
        <strong>Take the offer back?</strong> The client’s link stops working
        {state === 'signed' && ', and their signature is deleted'}. You can then change the quote
        and send a new offer.
      </p>
      <div className="actions">
        <Button autoFocus loading={isPending} disabled={isBusy && !isPending} onClick={onTakeBack}>
          Take it back
        </Button>
        <Button
          disabled={isBusy}
          onClick={() => {
            setIsAsking(false);
          }}
        >
          Leave it
        </Button>
      </div>
    </div>
  );
}
