import type { ApiError } from '@parity/contracts';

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

/** No answer came. The server may have done what was asked, or may still do it. */
export const isUnanswered = (error: unknown) => error instanceof RequestError && error.status === 0;

/**
 * Returns the JSON of a reply, or throws a `RequestError`. The client's page uses this without the
 * schemas of the API, which would be a third of its size.
 */
export async function send(
  path: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`/api/v1/${path}`, {
      ...init,
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
    // The host's own limit answers in plain text, before the request reaches the API.
    const limited =
      response.status === 429 && !response.headers.get('Content-Type')?.includes('json');
    body = limited ? undefined : await response.json();
  } catch {
    throw new RequestError(0, 'Parity could not be reached. Check your connection and try again.');
  }
  if (response.ok) return body;
  // Something in between, such as a proxy, may have answered instead of the API.
  const { error } = (body ?? {}) as { error?: Partial<ApiError['error']> };
  throw new RequestError(
    response.status,
    error?.message ??
      (response.status === 429
        ? 'Too many requests in a short time. Wait a minute and try again.'
        : 'Parity is not available right now.'),
    error?.code,
  );
}

export const json = (method: string, body: object) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
