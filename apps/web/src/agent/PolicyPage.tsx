import { canConfirmTogether, type ConfirmRequest, type PolicyView } from '@parity/contracts';
import { catalogue, itemIds, type ItemId } from '@parity/coverage';
import { StatusLabel } from '@parity/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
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
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [openId, setOpenId] = useState<ItemId | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  /** The element to move to, once it is on the page. */
  const focusNext = useRef<string | null>(null);

  // What was read never changes, so an item stays in its list after it is confirmed.
  const single = itemIds.filter((itemId) => !canConfirmTogether(items[itemId]));
  const together = itemIds.filter((itemId) => canConfirmTogether(items[itemId]));
  const isOpen = (itemId: ItemId) => items[itemId].confirmed === null;
  const left = itemIds.filter(isOpen).length;
  const nothingFound = itemIds.every((itemId) => items[itemId].flag === 'not_found');
  const [byHand, setByHand] = useState(false);
  const askFirst = nothingFound && left === itemIds.length && !byHand;
  const togetherLeft = together.filter(isOpen).length;

  const confirm = useMutation({
    mutationFn: (change: ConfirmRequest) => confirmPolicy(policy.id, change),
    onSuccess: (updated, change) => {
      queryClient.setQueryData(['policy', policy.id], updated);
      moveOn(updated, change);
    },
    onError: (error) => {
      // Reading the policy again brings up the page for an ended demo.
      if (sessionEnded(error)) {
        void queryClient.invalidateQueries({ queryKey: ['policy', policy.id] });
      }
    },
  });

  function open(itemId: ItemId | null) {
    setOpenId(itemId);
    const source = itemId && items[itemId].source;
    setShown(source ? { source, jump: false } : null);
  }

  /** Opens the next item to check, so that the agent can go on without searching for it. */
  function moveOn(updated: PolicyView, change: ConfirmRequest) {
    const stillOpen = (itemId: ItemId) => updated.items[itemId].confirmed === null;
    if (change.action === 'confirm_checked') {
      void message.success('Confirmed the values with a source');
    } else {
      void message.success(`${catalogue[change.item.itemId].label}: confirmed`);
    }
    if (updated.confirmedPolicy) {
      open(null);
      focusNext.current = 'done';
      return;
    }
    const current = change.action === 'confirm_item' ? change.item.itemId : undefined;
    const list = current && together.includes(current) ? together : single;
    const after = current ? list.indexOf(current) + 1 : 0;
    const next = [...list.slice(after), ...list.slice(0, after)].find(stillOpen);
    open(next ?? null);
    focusNext.current = next ? `${next}-row` : list === single ? 'together' : 'single';
  }

  // After every render, because the saved policy can arrive one render later than the rest.
  useEffect(() => {
    const target = focusNext.current && document.getElementById(focusNext.current);
    if (!target) return;
    focusNext.current = null;
    target.focus();
  });

  function backToItem() {
    document.getElementById(`${openId}-row`)?.focus();
  }

  const rows = (list: ItemId[]) => (
    <ul className="items">
      {list.map((itemId) => (
        <ItemRow
          key={itemId}
          itemId={itemId}
          item={items[itemId]}
          pages={pages}
          open={openId === itemId}
          saving={confirm.isPending}
          error={
            confirm.isError &&
            confirm.variables.action === 'confirm_item' &&
            confirm.variables.item.itemId === itemId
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
            confirm.mutate({
              action: 'confirm_item',
              item: { itemId, value },
            });
          }}
        />
      ))}
    </ul>
  );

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
                  focusNext.current = 'single';
                }}
              >
                It is a policy: enter the values by hand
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
                    Only these confirmed values count as the current policy. You can still correct
                    them. Comparing them with quotes is not available yet.
                  </p>
                </section>
              )}

              {single.length > 0 && (
                <section aria-labelledby="single">
                  <h2 id="single" tabIndex={-1} className="section-title">
                    Check one by one
                  </h2>
                  <p className="section-note">
                    Each of these needs its own decision. A value is filled in when its words were
                    found in the policy but leave something open. Otherwise the AI found nothing, or
                    the value was refused.
                  </p>
                  {rows(single)}
                </section>
              )}

              {together.length > 0 && (
                <section aria-labelledby="together">
                  <h2 id="together" tabIndex={-1} className="section-title">
                    Found in plain words
                  </h2>
                  <p className="section-note">
                    Each line names the item and one value and says nothing else, and no other line
                    was found that mentions the item. Still compare them with the policy: an
                    endorsement can change a cover without naming it.
                  </p>
                  {rows(together)}
                  {bulkError() && (
                    <p id="together-error" className="field-error" role="alert">
                      {bulkError()}
                    </p>
                  )}
                  {togetherLeft > 0 && (
                    <Button
                      className="confirm-together"
                      type="primary"
                      loading={confirm.isPending && confirm.variables.action === 'confirm_checked'}
                      disabled={confirm.isPending}
                      aria-describedby={bulkError() ? 'together-error' : undefined}
                      onClick={() => {
                        confirm.mutate({ action: 'confirm_checked' });
                      }}
                    >
                      {togetherLeft === 1 ? 'Confirm this value' : `Confirm these ${togetherLeft}`}
                    </Button>
                  )}
                </section>
              )}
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

  function bulkError(): string | undefined {
    return confirm.isError && confirm.variables.action === 'confirm_checked'
      ? messageOf(confirm.error)
      : undefined;
  }
}
