import {
  apiErrorSchema,
  demoSchema,
  healthSchema,
  policyViewSchema,
  samplesSchema,
  type ConfirmRequest,
  type Health,
} from '@parity/contracts';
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
  ) {
    super(message);
  }
}

export const messageOf = (error: unknown) =>
  error instanceof RequestError ? error.message : 'Something went wrong. Please try again.';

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

/** A sample's id, or a PDF file. Starts a demo first; the API continues one that is running. */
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
  // A live reading may take two attempts of 30 seconds.
  return request(policyViewSchema, 'policies', init, 90_000);
}

export const getPolicy = (id: string, { signal }: Signal) =>
  request(policyViewSchema, `policies/${encodeURIComponent(id)}`, { signal });

export const confirmPolicy = (id: string, change: ConfirmRequest) =>
  request(policyViewSchema, `policies/${encodeURIComponent(id)}`, json('PATCH', change));
