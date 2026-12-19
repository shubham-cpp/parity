import {
  apiErrorSchema,
  demoSchema,
  healthSchema,
  policyViewSchema,
  readPolicySchema,
  quotesViewSchema,
  reviewViewSchema,
  samplesSchema,
  submissionViewSchema,
  type AcceptRequest,
  type ConfirmRequest,
  type Health,
  type SaveSubmission,
} from '@parity/contracts';
import type { ItemId, Value } from '@parity/coverage';
import type { z } from 'zod';

type Signal = { signal: AbortSignal };

/** Resolves for both healthy (200) and unavailable (503); rejects when the API gives no valid reply. */
export async function getHealth({ signal }: Signal): Promise<Health> {
  const response = await fetch('/api/v1/health', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  return healthSchema.parse(await response.json());
}

/** A failed request. The message is written for the user. */
export class RequestError extends Error {
  constructor(
    /** 0 when no answer came. */
    readonly status: number,
    message: string,
    /** The API's name for the reason, where there is one. */
    readonly code?: string,
  ) {
    super(message);
  }
}

export const messageOf = (error: unknown) =>
  error instanceof RequestError ? error.message : 'Something went wrong. Please try again.';

/** Something was changed since the page was loaded, so this change was refused. */
export const isConflict = (error: unknown) =>
  error instanceof RequestError && error.code === 'CASE_CHANGED';

/** No answer came. The server may have done what was asked, or may still do it. */
export const isUnanswered = (error: unknown) => error instanceof RequestError && error.status === 0;

/** The demo has ended, or was never started in this browser. */
export const sessionEnded = (error: unknown) =>
  error instanceof RequestError && error.status === 401;

async function request<T>(
  schema: z.ZodType<T>,
  path: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`/api/v1/${path}`, {
      ...init,
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
    body = await response.json();
  } catch {
    throw new RequestError(0, 'Parity could not be reached. Check your connection and try again.');
  }
  if (!response.ok) {
    const failure = apiErrorSchema.safeParse(body);
    throw new RequestError(
      response.status,
      failure.success ? failure.data.error.message : 'Parity is not available right now.',
      failure.success ? failure.data.error.code : undefined,
    );
  }
  return schema.parse(body);
}

const json = (method: string, body: object): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const getSamples = ({ signal }: Signal) => request(samplesSchema, 'samples', { signal });

/** Opens a sample by its id, or a PDF file. Starts a demo first; the API continues one that is running. */
export async function addPolicy(source: string | File) {
  await request(demoSchema, 'demo', { method: 'POST' });
  let init: RequestInit;
  if (typeof source === 'string') {
    init = json('POST', { sampleId: source });
  } else {
    const form = new FormData();
    form.set('file', source);
    init = { method: 'POST', body: form };
  }
  return request(policyViewSchema, 'policies', init);
}

/**
 * Has the AI read an opened policy, and waits for it. The reading may take two attempts of 30 seconds.
 * Vercel ends the request after 120.
 */
export const readPolicy = (id: string) =>
  request(
    policyViewSchema,
    `policies/${encodeURIComponent(id)}/reading`,
    { method: 'POST' },
    90_000,
  );

export const getPolicy = (id: string, { signal }: Signal) =>
  request(policyViewSchema, `policies/${encodeURIComponent(id)}`, { signal });

// Each change names the revision that the page showed. The API refuses it when that is an old one.
export const confirmPolicy = (id: string, revision: number, change: ConfirmRequest) =>
  request(
    readPolicySchema,
    `policies/${encodeURIComponent(id)}?revision=${revision}`,
    json('PATCH', change),
  );

const at = (policyId: string, rest: string) => `policies/${encodeURIComponent(policyId)}/${rest}`;

export const getSubmission = (policyId: string, init: Partial<Signal> = {}) =>
  request(submissionViewSchema, at(policyId, 'submission'), init);

export const saveSubmission = (policyId: string, revision: number, changes: SaveSubmission) =>
  request(submissionViewSchema, at(policyId, `submission?revision=${revision}`), {
    ...json('PATCH', changes),
    // Lets the last change arrive when the agent closes the page right after it.
    keepalive: true,
  });

export const getQuotes = (policyId: string, { signal }: Signal) =>
  request(quotesViewSchema, at(policyId, 'quotes'), { signal });

const reviewAt = (policyId: string, carrierId: string, rest = '') =>
  at(policyId, `reviews/${encodeURIComponent(carrierId)}${rest}`);

export const getReview = (policyId: string, carrierId: string, { signal }: Signal) =>
  request(reviewViewSchema, reviewAt(policyId, carrierId), { signal });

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
  if ('undo' in decision) return request(reviewViewSchema, path, { method: 'DELETE' });
  const init = 'body' in decision ? json('PUT', decision.body) : { method: 'PUT' };
  return request(reviewViewSchema, path, init);
}
