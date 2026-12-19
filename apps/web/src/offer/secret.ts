import { recall, remember } from '../tab-storage';

const KEY = 'client-offer:secret';

/**
 * The secret of the link. It comes after the # of the address, which a browser never sends to any server.
 * From there it moves into the memory of this tab, so that it is not left in the address bar, in the
 * history or at the foot of a printed page. If the tab cannot remember it, it stays in the address, or
 * loading the page again would lose the offer.
 */
export function takeSecret(): string {
  const secret = location.hash.slice(1);
  if (!secret) return recall(KEY) ?? '';
  if (remember(KEY, secret)) history.replaceState(null, '', location.pathname + location.search);
  return secret;
}
