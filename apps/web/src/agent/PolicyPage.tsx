import type { ConfirmRequest, PolicyView, ReadPolicy } from '@parity/contracts';
import { isSameValue, itemIds, labelOf, type ItemId } from '@parity/coverage';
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
import { Steps } from './Steps';
import { useIsBusy } from './useIsBusy';
import { useReading, type Reading } from './useReading';
import { Values } from './Values';
import { WaitingItems } from './WaitingItems';
import { afterReload, originText } from './wording';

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

/** The open item, its source in the text, and where the focus goes next. */
interface Open {
  itemId: ItemId | null;
  shown: Shown | null;
  goTo?: 'item' | 'done' | undefined;
  /** The values came while the agent was busy with the page, so nothing was opened. */
  late?: true;
}

const isOpen = ({ items }: ReadPolicy, itemId: ItemId) => items[itemId].confirmed === null;

function openAt({ items }: ReadPolicy, itemId: ItemId | null, goTo?: Open['goTo']): Open {
  const source = itemId && items[itemId].source;
  return { itemId, shown: source ? { source, jump: false } : null, goTo };
}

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
  const first = read && (asked ?? itemIds.find((itemId) => isOpen(read, itemId)) ?? null);
  const [open, setOpen] = useState(() => read && openAt(read, first, asked && 'item'));
  const [isBusy, setIsBusy] = useIsBusy(!read);
  // The values have just come. Nothing moves under the hands of an agent who is already at work.
  if (read && !open) {
    setOpen(isBusy ? { itemId: null, shown: null, late: true } : openAt(read, first, 'item'));
  }
  const openId = open?.itemId ?? null;

  const confirm = useMutation({
    mutationFn: (change: ConfirmRequest) => confirmPolicy(policy.id, read?.revision ?? 0, change),
    onSuccess: (updated, { itemId }) => {
      queryClient.setQueryData(['policy', policy.id], updated);
      // The next item that is still open, and after the last one those that were skipped.
      const after = itemIds.indexOf(itemId) + 1;
      const next = [...itemIds.slice(after), ...itemIds.slice(0, after)].find((candidate) =>
        isOpen(updated, candidate),
      );
      setOpen(openAt(updated, next ?? null, next ? 'item' : 'done'));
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
  const wentTo = useRef<Open>(null);
  useEffect(() => {
    if (!open?.goTo || wentTo.current === open) return;
    const target = document.getElementById(open.goTo === 'done' ? 'done' : (open.itemId ?? ''));
    if (!target) return;
    wentTo.current = open;
    target.scrollIntoView({ block: 'start' });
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
          {read ? (
            <Lockable sent={policy.sent}>
              <Values
                policy={read}
                openId={openId}
                saving={confirm.isPending}
                failed={
                  confirm.isError && !savedAnyway
                    ? {
                        itemId: confirm.variables.itemId,
                        message: (query.isError ? messageOf : afterReload)(confirm.error),
                      }
                    : undefined
                }
                savedAnyway={savedAnyway}
                onByHand={() => {
                  setOpen(openAt(read, first, 'item'));
                }}
                onToggle={(itemId) => {
                  setOpen(openAt(read, openId === itemId ? null : itemId));
                }}
                onShowInText={(source) => {
                  setOpen({ itemId: openId, shown: { source, jump: true } });
                }}
                onConfirm={(itemId, value) => {
                  const change = { itemId, read: read.items[itemId].value, value };
                  void runOne(() => confirm.mutateAsync(change));
                }}
              />
            </Lockable>
          ) : (
            <WaitingItems isReading={reading.phase !== 'failed'} />
          )}
          <p className="section-note">
            This demo is deleted on {deletedAt.format(new Date(policy.expiresAt))}. The PDF itself
            is not stored.
          </p>
        </div>

        <PolicyText
          pages={policy.pages}
          shown={open?.shown ?? null}
          itemLabel={openId && labelOf(openId)}
          onBack={() => {
            document.getElementById(`${openId}-row`)?.focus();
          }}
        />
      </div>
      {read && open?.late && (
        <p className="values-ready">
          <Button
            type="primary"
            onClick={() => {
              setOpen(openAt(read, first, 'item'));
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
