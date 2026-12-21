import { RequestError } from '../api';

/** An answer such as 401 or 404 stays the same, so only other failures are tried again. */
export const retry = (failures: number, error: unknown) =>
  failures < 2 && !(error instanceof RequestError && error.status >= 400 && error.status < 500);

/**
 * For everything worked out from the policy and the answers. It is loaded again each time a page
 * opens, because a change on another page makes the old result wrong.
 */
export const alwaysFresh = { retry, gcTime: 0 };
