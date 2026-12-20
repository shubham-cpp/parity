import type { ConfirmRequest, PolicyView, ReadPolicy } from '@parity/contracts';
import { isSameValue, itemIds, type ItemId } from '@parity/coverage';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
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
import { PageLoading } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { useOneAtATime } from '../useOneAtATime';
import { LoadProblem } from './LoadProblem';
import { Lockable, LockedNote } from './Locked';
import { PolicyText, type Shown } from './PolicyText';
import { retry } from './queries';
import { showWhole } from './showWhole';
import { Steps } from './Steps';
import { useIsBusy } from './useIsBusy';
import { useReading, type Reading } from './useReading';
import { Values } from './Values';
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

/** Where the page goes by itself, and which item it starts with. */
interface Step {
  goTo?: ItemId | 'done';
  /** The values came while the agent was busy with the page, so it stays as it is. */
  late?: true;
}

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
  const start = (policy: ReadPolicy) => {
    setStep(first ? { goTo: first } : {});
    setShown(first ? sourceOf(policy, first) : null);
  };
  // The values have just come. Nothing moves under the hands of an agent who is already at work.
  if (read && !step) {
    if (isBusy) setStep({ late: true });
    else start(read);
  }

  const confirm = useMutation({
    mutationFn: (change: ConfirmRequest) => confirmPolicy(policy.id, read?.revision ?? 0, change),
    onSuccess: (updated, { itemId }) => {
      queryClient.setQueryData(['policy', policy.id], updated);
      // The next item that is still open, and after the last one those that were skipped.
      const order = shownOrder(updated);
      const after = order.indexOf(itemId) + 1;
      const next = [...order.slice(after), ...order.slice(0, after)].find((candidate) =>
        isOpen(updated, candidate),
      );
      setStep({ goTo: next ?? 'done' });
      if (next) setShown(sourceOf(updated, next));
    },
    onError: async (error) => {
      // The page shows something that may no longer be true, or the demo has ended. The message waits
      // for the reload, and what was typed stays in the form.
      const isRefused = error instanceof RequestError && error.status === 409;
      if (isRefused || isUnanswered(error) || sessionEnded(error)) {
        await queryClient.invalidateQueries({ queryKey: ['policy', policy.id] });
      }
    },
  });

  const runOne = useOneAtATime();

  // A reply can get lost on its way back. The page then loads again, and shows whether the change came.
  const { itemId: sentFor, value: sent } = confirm.variables ?? {};
  const stored = sentFor && read?.items[sentFor].confirmed;
  const savedAnyway =
    isUnanswered(confirm.error) &&
    !query.isError &&
    stored &&
    sent &&
    isSameValue(stored.value, sent)
      ? sentFor
      : undefined;

  // After every render, because the saved policy can arrive one render later than the rest.
  const went = useRef<Step>(null);
  useEffect(() => {
    // The form that was just saved has to be gone first, because what is below it moves up.
    if (!step?.goTo || went.current === step || confirm.isPending) return;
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
        <p className="crumb">
          <Link to="/policies/new">All sample policies</Link>
        </p>
        <PageTitle className="page-title">{policy.title}</PageTitle>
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
                savingId={confirm.isPending ? confirm.variables.itemId : undefined}
                failed={
                  confirm.isError && !savedAnyway
                    ? {
                        itemId: confirm.variables.itemId,
                        message: (query.isError ? messageOf : afterReload)(confirm.error),
                      }
                    : undefined
                }
                savedId={confirm.isSuccess ? sentFor : savedAnyway}
                wasLost={savedAnyway !== undefined}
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
                  const change = { itemId, read: read.items[itemId].value, value };
                  void runOne(() => confirm.mutateAsync(change));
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
    <div className={onRetry ? 'origin origin-failed' : 'origin'}>
      <strong>{title}</strong>
      <p>{text}</p>
      {onRetry && (
        <p className="origin-actions">
          <Button type="primary" onClick={onRetry}>
            Try again
          </Button>
          <Link to="/policies/new">Choose another policy</Link>
        </p>
      )}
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
