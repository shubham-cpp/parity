import type {
  AcceptRequest,
  ConfirmRequest,
  CurrentDemo,
  Demo,
  Health,
  OfferView,
  PolicyView,
  QuotesView,
  ReadPolicy,
  ReviewView,
  Samples,
  SaveSubmission,
  SendRequest,
  SentView,
  SubmissionView,
} from '@parity/contracts';
import type { ItemId, Value } from '@parity/coverage';

import { json, RequestError, send } from './request';

export { isUnanswered, messageOf, RequestError } from './request';

type Signal = { signal: AbortSignal };

/** Resolves for both healthy (200) and unavailable (503); rejects when the API gives no valid reply. */
export async function getHealth({ signal }: Signal): Promise<Health> {
  const response = await fetch('/api/v1/health', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  const body: unknown = await response.json();
  if (!isHealth(body)) throw new Error('The API gave no valid health reply');
  return body;
}

const isHealth = (body: unknown): body is Health =>
  typeof body === 'object' &&
  body !== null &&
  'status' in body &&
  (body.status === 'ok' || body.status === 'unavailable');

/** Something was changed since the page was loaded, so this change was refused. */
export const isConflict = (error: unknown) =>
  error instanceof RequestError && error.code === 'CASE_CHANGED';

/** The demo has ended, or was never started in this browser. */
export const sessionEnded = (error: unknown) =>
  error instanceof RequestError && error.status === 401;

export const getSamples = ({ signal }: Signal) => send<Samples>('samples', { signal });

/**
 * Opens a sample by its id, or a PDF file. Starts a demo first; the API continues one that is
 * running.
 */
export async function addPolicy(source: string | File) {
  await send<Demo>('demo', { method: 'POST' });
  let init: RequestInit;
  if (typeof source === 'string') {
    init = json('POST', { sampleId: source });
  } else {
    const form = new FormData();
    form.set('file', source);
    init = { method: 'POST', body: form };
  }
  return send<PolicyView>('policies', init);
}

/** The demo of this browser, if it has one. Asking never starts one. */
export const getDemo = ({ signal }: Signal) => send<CurrentDemo>('demo', { signal });

/** Leaves the running demo for an empty one. `leaveOffer` says that the agent knows an offer is out. */
export const startFreshDemo = (leaveOffer: boolean) =>
  send<Demo>('demo/fresh', json('POST', { leaveOffer }));

/** A fresh demo was refused, because the agent was not asked about an offer that is out. */
export const leavesOffer = (error: unknown) =>
  error instanceof RequestError && error.code === 'OFFER_WOULD_BE_LEFT';

/** Opens the sample bakery with its values and answers. The server fills them in, and marks them so. */
export async function addPreparedPolicy() {
  await send<Demo>('demo', { method: 'POST' });
  return send<PolicyView>('policies/prepared', { method: 'POST' });
}

/**
 * Has the AI read an opened policy, and waits for it. The reading may take two attempts of 30
 * seconds. Vercel ends the request after 120.
 */
export const readPolicy = (id: string) =>
  send<PolicyView>(`policies/${encodeURIComponent(id)}/reading`, { method: 'POST' }, 90_000);

export const getPolicy = (id: string, { signal }: Signal) =>
  send<PolicyView>(`policies/${encodeURIComponent(id)}`, { signal });

// Each change names the revision that the page showed. The API refuses it when that is an old one.
export const confirmPolicy = (id: string, revision: number, change: ConfirmRequest) =>
  send<ReadPolicy>(
    `policies/${encodeURIComponent(id)}?revision=${revision}`,
    json('PATCH', change),
  );

const at = (policyId: string, rest: string) => `policies/${encodeURIComponent(policyId)}/${rest}`;

export const getSubmission = (policyId: string, init: Partial<Signal> = {}) =>
  send<SubmissionView>(at(policyId, 'submission'), init);

export const saveSubmission = (policyId: string, revision: number, changes: SaveSubmission) =>
  send<SubmissionView>(at(policyId, `submission?revision=${revision}`), {
    ...json('PATCH', changes),
    // Lets the last change arrive when the agent closes the page right after it.
    keepalive: true,
  });

export const getQuotes = (policyId: string, { signal }: Signal) =>
  send<QuotesView>(at(policyId, 'quotes'), { signal });

const reviewAt = (policyId: string, carrierId: string, rest = '') =>
  at(policyId, `reviews/${encodeURIComponent(carrierId)}${rest}`);

export const getReview = (policyId: string, carrierId: string, { signal }: Signal) =>
  send<ReviewView>(reviewAt(policyId, carrierId), { signal });

/** One decision about a quote. `undo` takes back the same decision. */
export type Decision =
  | { kind: 'endorsements'; id: string; undo?: true }
  | { kind: 'acceptances'; id: ItemId; body: AcceptRequest }
  | { kind: 'supplied'; id: ItemId; body: Value }
  | { kind: 'acceptances' | 'supplied'; id: ItemId; undo: true };

export function decide(policyId: string, carrierId: string, revision: number, decision: Decision) {
  const path = reviewAt(
    policyId,
    carrierId,
    `/${decision.kind}/${encodeURIComponent(decision.id)}?revision=${revision}`,
  );
  if ('undo' in decision) return send<ReviewView>(path, { method: 'DELETE' });
  const init = 'body' in decision ? json('PUT', decision.body) : { method: 'PUT' };
  return send<ReviewView>(path, init);
}

export const getOffer = (policyId: string, { signal }: Signal) =>
  send<OfferView>(at(policyId, 'offer'), { signal });

/** The reply has the secret of the link, which comes only once. */
export const sendOffer = (policyId: string, revision: number, offer: SendRequest) =>
  send<SentView>(at(policyId, `offer?revision=${revision}`), json('POST', offer));

export const takeBackOffer = (policyId: string, revision: number) =>
  send<OfferView>(at(policyId, `offer?revision=${revision}`), { method: 'DELETE' });

export const bindOffer = (policyId: string, revision: number) =>
  send<OfferView>(at(policyId, `offer/binding?revision=${revision}`), { method: 'POST' });
