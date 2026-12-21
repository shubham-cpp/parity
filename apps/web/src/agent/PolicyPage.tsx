import type { ConfirmRequest, PolicyView, ReadPolicy } from '@parity/contracts';
import { isSameValue, itemIds } from '@parity/coverage';
import type { ItemId } from '@parity/coverage';
import { notifyManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import {
  confirmPolicy,
  getPolicy,
  isUnanswered,
  messageOf,
  RequestError,
  sessionEnded,
} from '../api';
import { Note } from '../Note';
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { LoadProblem } from './LoadProblem';
import { Lockable, LockedNote } from './Locked';
import { PolicyText } from './PolicyText';
import type { Shown } from './PolicyText';
import { retry } from './queries';
import { showWhole } from './showWhole';
import { Steps } from './Steps';
import { useIsBusy } from './useIsBusy';
import { useReading } from './useReading';
import type { Reading } from './useReading';
import { Values } from './Values';
import type { Saves, Step } from './Values';
import { WaitingItems } from './WaitingItems';
import { afterReload, originText } from './wording';
import { shownOrder } from './written-same';

/** How often to ask for a reading that another request does. */
const ASK_AGAIN_MS = 2_000;

export function PolicyPage() {
  const { id = '' } = useParams();
  const policy = useQuery({
    queryKey: ['policy', id],
    queryFn: (context) => getPolicy(id, context),
    retry,
    refetchInterval: ({ state }) => state.data?.state === 'reading' && ASK_AGAIN_MS,
  });

  const { data, error } = policy;
  const isGone = sessionEnded(error) || (error instanceof RequestError && error.status === 404);
  if (data && !isGone) return <PolicyCheck key={id} policy={data} query={policy} />;
  if (policy.isPending) return <PageLoading />;
  return <LoadProblem what="policy" policyId={id} query={policy} />;
}

const deletedAt = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

const isOpen = ({ items }: ReadPolicy, itemId: ItemId) => items[itemId].confirmed === null;

const sourceOf = ({ items }: ReadPolicy, itemId: ItemId): Shown => ({
  itemId,
  source: items[itemId].source,
  jump: false,
});

interface Props {
  policy: PolicyView;
  query: Pick<UseQueryResult, 'isError' | 'isPaused'>;
}

/** The text beside the values. While there are none, it shows what is being looked for. */
function PolicyCheck({ policy, query }: Props) {
  const read = policy.state === 'read' ? policy : null;
  const hasValues = read && itemIds.some((itemId) => read.items[itemId].failure !== 'not_found');
  const queryClient = useQueryClient();
  const reading = useReading(policy, query);

  // A review links here when the current policy's own value is unknown.
  const { hash } = useLocation();
  const asked = itemIds.find((itemId) => hash === `#${itemId}`);
  const first = read
    ? (asked ?? shownOrder(read).find((itemId) => isOpen(read, itemId)))
    : undefined;
  const [step, setStep] = useState<Step | null>(
    () => read && (asked && first ? { goTo: first } : {}),
  );
  const [shown, setShown] = useState(() => (read && first ? sourceOf(read, first) : null));
  const [isBusy, setIsBusy] = useIsBusy(!read);
  const start = (loaded: ReadPolicy) => {
    setStep(first ? { goTo: first } : {});
    setShown(first ? sourceOf(loaded, first) : null);
  };
  // The values have just come. Nothing moves under the hands of an agent who is already at work.
  if (read && !step) {
    if (isBusy) setStep({ late: true });
    else start(read);
  }

  const { mutateAsync: send } = useMutation({
    mutationFn: ({ revision, change }: { revision: number; change: ConfirmRequest }) =>
      confirmPolicy(policy.id, revision, change),
  });
  const [saves, setSaves] = useState<Saves>({});
  const setSave = (itemId: ItemId, state: Saves[ItemId]) => {
    setSaves((now) => ({ ...now, [itemId]: state }));
  };
  const sending = useRef(new Set<ItemId>());
  /** The revision after all that was sent. A change that failed leaves the one before it. */
  const latest = useRef<Promise<number>>(undefined);

  /**
   * Saves one change after the other. Each one builds on those from this page only, so after a
   * change in another window the API refuses them all, and the agent looks again.
   */
  async function save(change: ConfirmRequest, seen: number) {
    const { itemId } = change;
    if (sending.current.has(itemId)) return;
    sending.current.add(itemId);
    setSave(itemId, { state: 'sending' });
    const before = latest.current ?? Promise.resolve(seen);
    const reply = before.then((revision) => send({ revision, change }));
    const after = reply.then(
      ({ revision }) => revision,
      () => before,
    );
    latest.current = after;
    const key = ['policy', policy.id];
    // A chain, not try and finally, which React Compiler cannot compile yet.
    await reply
      .then((updated) => {
        const { activeElement } = document;
        const isHere =
          activeElement === document.body ||
          Boolean(document.getElementById(itemId)?.contains(activeElement));
        queryClient.setQueryData(key, updated);
        // After the page has got the policy: the form that was just saved has to be gone first,
        // because what is below it moves up.
        notifyManager.schedule(() => {
          setSave(itemId, { state: 'saved' });
          if (isHere) goOn(updated, itemId);
        });
      })
      .catch(async (error: unknown) => {
        // The page shows something that may no longer be true, or the demo has ended. The message
        // waits for the reload, and what was typed stays in the form.
        const isRefused = error instanceof RequestError && error.status === 409;
        if (isRefused || isUnanswered(error) || sessionEnded(error)) {
          await queryClient.invalidateQueries({ queryKey: key });
        }
        const isReloaded = queryClient.getQueryState(key)?.status !== 'error';
        const now = queryClient.getQueryData<PolicyView>(key);
        const stored = now?.state === 'read' ? now.items[itemId].confirmed : null;
        // A reply can get lost on its way back, after the change came.
        const isSaved =
          isUnanswered(error) && isReloaded && stored && isSameValue(stored.value, change.value);
        notifyManager.schedule(() => {
          setSave(
            itemId,
            isSaved
              ? { state: 'saved', wasLost: true }
              : { state: 'failed', message: (isReloaded ? afterReload : messageOf)(error) },
          );
        });
      })
      .finally(() => {
        sending.current.delete(itemId);
        if (latest.current === after) latest.current = undefined;
      });
  }

  /** To the next item that is still open, and after the last one to those that were skipped. */
  function goOn(updated: ReadPolicy, itemId: ItemId) {
    const order = shownOrder(updated);
    const after = order.indexOf(itemId) + 1;
    const open = [...order.slice(after), ...order.slice(0, after)].filter((id) =>
      isOpen(updated, id),
    );
    const next = open.find((id) => !sending.current.has(id));
    if (open.length > 0 && !next) return;
    setStep({ goTo: next ?? 'done' });
    if (next) setShown(sourceOf(updated, next));
  }

  // After every render, because the saved policy can arrive one render later than the rest.
  const went = useRef<Step>(null);
  useEffect(() => {
    if (!step?.goTo || went.current === step) return;
    const target = document.getElementById(step.goTo) ?? document.getElementById('nothing');
    if (!target) return;
    went.current = step;
    showWhole(target);
    // An item's Confirm button, or its first answer when there is nothing to accept.
    const control = target.querySelector<HTMLElement>('[data-first], input[type=radio]');
    (control ?? target).focus({ preventScroll: true });
  });

  return (
    <>
      <title>{`${policy.title} | Parity`}</title>
      <Steps
        policyId={policy.id}
        current="policy"
        sent={policy.sent}
        confirmed={Boolean(read?.confirmedPolicy)}
      />
      <header className="page-head">
        <p className="case-name case-line">
          <span>{policy.title}</span>
          <span aria-hidden>·</span>
          <Link to="/policies/new">All sample policies</Link>
        </p>
        <PageTitle className="page-title">Check each value</PageTitle>
        {hasValues && !step?.late && (
          <p className="lede">
            The AI suggests the values. Compare each one with the policy’s words beside it. Press
            those words to read what stands around them.
          </p>
        )}
        <About
          {...(read ? originText(read.origin) : reading)}
          onRetry={
            reading.phase === 'failed'
              ? () => {
                  reading.retry();
                  setIsBusy(false);
                  document.getElementById('values')?.focus(); // the button goes away
                }
              : undefined
          }
        />
        <LockedNote policyId={policy.id} sent={policy.sent} />
      </header>

      <div className="check">
        <div className="check-items">
          {read && !step?.late ? (
            <Lockable sent={policy.sent}>
              <Values
                policy={read}
                shown={shown}
                step={step}
                saves={saves}
                onByHand={() => {
                  start(read);
                }}
                onLook={(itemId) => {
                  // Another line about the same item stays marked.
                  setShown((now) => (now?.itemId === itemId ? now : sourceOf(read, itemId)));
                }}
                onShowInText={(itemId, source) => {
                  setShown({ itemId, source, jump: true });
                }}
                onConfirm={(itemId, value) => {
                  void save({ itemId, read: read.items[itemId].value, value }, read.revision);
                }}
              />
            </Lockable>
          ) : (
            <WaitingItems isReading={reading.phase !== 'failed'} items={read?.items} />
          )}
          <p className="section-note">
            This demo is deleted on {deletedAt.format(new Date(policy.expiresAt))}. The PDF itself
            is not stored.
          </p>
        </div>

        <PolicyText
          pages={policy.pages}
          shown={shown}
          onBack={(itemId) => {
            document.getElementById(`${itemId}-words`)?.focus();
          }}
        />
      </div>
      {read && step?.late && (
        <p className="values-ready">
          <Button
            type="primary"
            onClick={() => {
              start(read);
            }}
          >
            The values are ready. Check them
          </Button>
        </p>
      )}
      <Announcement reading={reading} />
    </>
  );
}

interface AboutProps {
  title: string;
  text: string;
  onRetry: (() => void) | undefined;
}

/** Where the values come from, or what happens while there are none. */
function About({ title, text, onRetry }: AboutProps) {
  return (
    <div className="origin">
      <Note isBad={onRetry !== undefined}>
        <strong>{title}</strong>
        <p>{text}</p>
        {onRetry && (
          <p className="actions">
            <Button type="primary" onClick={onRetry}>
              Try again
            </Button>
            <Link to="/policies/new">Choose another policy</Link>
          </p>
        )}
      </Note>
    </div>
  );
}

/** Tells a screen reader once when the reading starts, takes long and ends. */
function Announcement({ reading: { phase, title, text } }: { reading: Reading }) {
  const [waited] = useState(phase !== 'read');
  const [isThere, setIsThere] = useState(false);
  useEffect(() => {
    // Only a change inside an element that was there before is read out.
    const timer = setTimeout(() => {
      setIsThere(true);
    }, 100);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  return (
    <p className="visually-hidden" role="status">
      {waited && isThere && `${title}. ${text}`}
    </p>
  );
}
