import type { ConfirmRequest, PolicyView } from '@parity/contracts';
import { catalogue, itemIds, type ItemId } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from 'antd';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router';
import { confirmPolicy, getPolicy, messageOf, RequestError, sessionEnded } from '../api';
import { PageLoading, PageMessage } from '../PageStates';
import { PageTitle } from '../PageTitle';
import { ItemRow } from './ItemRow';
import { PolicyText, type Shown } from './PolicyText';
import { originText } from './wording';

export function PolicyPage() {
  const { id = '' } = useParams();
  const policy = useQuery({
    queryKey: ['policy', id],
    queryFn: (context) => getPolicy(id, context),
    // An answer such as 401 or 404 stays the same.
    retry: (failures, error) =>
      failures < 2 && !(error instanceof RequestError && error.status >= 400 && error.status < 500),
  });

  if (sessionEnded(policy.error)) {
    return (
      <PageMessage title="This demo has ended">
        <p>
          A demo and everything in it is deleted after 24 hours.{' '}
          <Link to="/policies/new">Start a new demo</Link>.
        </p>
      </PageMessage>
    );
  }
  if (policy.data) return <PolicyCheck key={id} policy={policy.data} />;
  if (policy.isPending) return <PageLoading />;
  if (policy.error instanceof RequestError && policy.error.status === 404) {
    return (
      <PageMessage title="This policy is not in your demo">
        <p>
          It may belong to an earlier one. <Link to="/policies/new">Choose a policy</Link>.
        </p>
      </PageMessage>
    );
  }
  return (
    <PageMessage title="The policy did not load">
      <p>{messageOf(policy.error)}</p>
      <Button loading={policy.isFetching} onClick={() => void policy.refetch()}>
        Try again
      </Button>
    </PageMessage>
  );
}

const deletedAt = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

function PolicyCheck({ policy }: { policy: PolicyView }) {
  const { items, origin, pages } = policy;
  const queryClient = useQueryClient();
  const isOpen = (itemId: ItemId) => items[itemId].confirmed === null;
  const left = itemIds.filter(isOpen).length;
  const nothingFound = itemIds.every((itemId) => items[itemId].failure === 'not_found');
  const [byHand, setByHand] = useState(false);
  const askFirst = nothingFound && left === itemIds.length && !byHand;

  const [openId, setOpenId] = useState<ItemId | null>(() => itemIds.find(isOpen) ?? null);
  const [shown, setShown] = useState<Shown | null>(() => sourceOf(openId));
  /** Where to go once it is on the page: an item, or the message that all is done. */
  const goTo = useRef<ItemId | 'done' | null>(null);

  function sourceOf(itemId: ItemId | null): Shown | null {
    const source = itemId && items[itemId].source;
    return source ? { source, jump: false } : null;
  }

  function open(itemId: ItemId | null) {
    setOpenId(itemId);
    setShown(sourceOf(itemId));
  }

  const confirm = useMutation({
    mutationFn: (change: ConfirmRequest) => confirmPolicy(policy.id, change),
    onSuccess: (updated, { itemId }) => {
      queryClient.setQueryData(['policy', policy.id], updated);
      // The next item that is still open, and after the last one those that were skipped.
      const after = itemIds.indexOf(itemId) + 1;
      const next = [...itemIds.slice(after), ...itemIds.slice(0, after)].find(
        (candidate) => updated.items[candidate].confirmed === null,
      );
      open(next ?? null);
      goTo.current = next ?? 'done';
    },
    onError: (error) => {
      // Reading the policy again brings up the page for an ended demo.
      if (sessionEnded(error)) {
        void queryClient.invalidateQueries({ queryKey: ['policy', policy.id] });
      }
    },
  });

  // After every render, because the saved policy can arrive one render later than the rest.
  useEffect(() => {
    const target = goTo.current && document.getElementById(goTo.current);
    if (!target) return;
    goTo.current = null;
    target.scrollIntoView({ block: 'start' });
    // An item's Confirm button, or its first answer when there is nothing to accept.
    const control = target.querySelector<HTMLElement>('[data-first], input[type=radio]');
    (control ?? target).focus({ preventScroll: true });
  });

  function backToItem() {
    document.getElementById(`${openId}-row`)?.focus();
  }

  const about = originText(origin);
  return (
    <>
      <title>{`${policy.title} | Parity`}</title>
      <header className="page-head">
        <p className="crumb">
          <Link to="/policies/new">All sample policies</Link>
        </p>
        <PageTitle className="page-title">{policy.title}</PageTitle>
        <div className="origin">
          <strong>{about.title}</strong>
          <p>{about.text}</p>
        </div>
      </header>

      <div className="check">
        <div className="check-items">
          {askFirst ? (
            <section className="nothing" aria-labelledby="nothing">
              <h2 id="nothing" className="section-title">
                This does not look like a policy
              </h2>
              <p>
                The AI found none of the {itemIds.length} items in this file. It may be something
                else, such as a lease, a certificate or an offer.
              </p>
              <p>
                <Link to="/policies/new">Choose another file</Link>
              </p>
              <Button
                onClick={() => {
                  setByHand(true);
                  goTo.current = openId;
                }}
              >
                Enter the values by hand
              </Button>
            </section>
          ) : (
            <>
              <div className="progress">
                <p role="status">
                  <strong>{itemIds.length - left}</strong> of {itemIds.length} values confirmed
                </p>
                <progress max={itemIds.length} value={itemIds.length - left} aria-hidden />
              </div>

              {policy.confirmedPolicy && (
                <section className="done" aria-labelledby="done">
                  <h2 id="done" tabIndex={-1} className="section-title">
                    <StatusLabel tone="good">Policy confirmed</StatusLabel>
                  </h2>
                  <p>
                    Only these confirmed values count as the current policy. You can still change
                    them. Comparing them with quotes is not available yet.
                  </p>
                </section>
              )}

              <section aria-labelledby="values">
                <h2 id="values" className="section-title">
                  Check each value
                </h2>
                <p className="section-note">
                  The AI suggests these values. Compare each one with the marked line and what
                  stands around it.
                </p>
                <ul className="items" onKeyDown={ignoreHeldEnter}>
                  {itemIds.map((itemId) => (
                    <ItemRow
                      key={itemId}
                      itemId={itemId}
                      item={items[itemId]}
                      pages={pages}
                      open={openId === itemId}
                      saving={confirm.isPending}
                      error={
                        confirm.isError && confirm.variables.itemId === itemId
                          ? messageOf(confirm.error)
                          : undefined
                      }
                      onToggle={() => {
                        open(openId === itemId ? null : itemId);
                      }}
                      onShowInText={(source) => {
                        setShown({ source, jump: true });
                      }}
                      onConfirm={(value) => {
                        const change = { itemId, read: items[itemId].value, value };
                        confirm.mutate(change);
                      }}
                    />
                  ))}
                </ul>
              </section>
            </>
          )}
          <p className="section-note">
            This demo is deleted on {deletedAt.format(new Date(policy.expiresAt))}. The PDF itself
            is not stored.
          </p>
        </div>

        <PolicyText
          pages={pages}
          shown={shown}
          itemLabel={openId && catalogue[openId].label}
          onBack={backToItem}
        />
      </div>
    </>
  );
}

/** A key that is held down repeats itself, and would confirm one item after the other. */
function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}
