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
 * Returns the JSON of a reply as `T`, or throws a `RequestError`. The reply is trusted, not parsed:
 * the server validates what it stores, and the API tests parse every reply that a page reads with
 * the schemas of `@parity/contracts`. Parsing here too would ship zod with every page.
 */
export async function send<T>(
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
    // The host's own limit answers in plain text, before the request reaches the API.
    const limited =
      response.status === 429 && !response.headers.get('Content-Type')?.includes('json');
    body = limited ? undefined : await response.json();
  } catch {
    throw new RequestError(0, 'Parity could not be reached. Check your connection and try again.');
  }
  if (response.ok) {
    // SAFETY: a reply of our own API, whose shape its tests check. TypeScript cannot know it.
    return body as T;
  }
  // Something in between, such as a proxy, may have answered instead of the API.
  const reason: object = hasError(body) ? body.error : {};
  const message = 'message' in reason && typeof reason.message === 'string' ? reason.message : null;
  const code = 'code' in reason && typeof reason.code === 'string' ? reason.code : undefined;
  throw new RequestError(
    response.status,
    message ??
      (response.status === 429
        ? 'Too many requests in a short time. Wait a minute and try again.'
        : 'Parity is not available right now.'),
    code,
  );
}

/** The API's own answers have an `error`, whose fields are read one by one. */
function hasError(body: unknown): body is { error: object } {
  return (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof body.error === 'object' &&
    body.error !== null
  );
}

/** What `JSON.stringify` writes as it is. */
export type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [key: string]: Json | undefined };

export const json = (method: string, body: Json) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
