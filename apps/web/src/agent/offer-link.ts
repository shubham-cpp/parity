/*
 * The server tells the secret of a link once and keeps only its hash. This tab remembers it, so that
 * the agent can come back to the page, and forgets it when it is closed.
 */

import { recallValid, remember } from '../tab-storage';

interface Remembered {
  /** Tells the link of this offer from that of an earlier one. */
  sentAt: string;
  token: string;
}

/** For a browser that stores nothing. Then a reload loses the link, and the page says so. */
const links = new Map<string, Remembered>();

const keyOf = (policyId: string) => `offer-link:${policyId}`;

export function rememberLink(policyId: string, link: Remembered) {
  links.set(policyId, link);
  remember(keyOf(policyId), JSON.stringify(link));
}

/** The address for the client. The secret is after the #, so it never reaches a server's log. */
export function linkOf(policyId: string, sentAt: string): string | null {
  const link = links.get(policyId) ?? recallValid(keyOf(policyId), isRemembered);
  return link?.sentAt === sentAt ? `${location.origin}/offer#${link.token}` : null;
}

function isRemembered(stored: unknown): stored is Remembered {
  if (typeof stored !== 'object' || stored === null) return false;
  if (!('sentAt' in stored && 'token' in stored)) return false;
  return typeof stored.sentAt === 'string' && typeof stored.token === 'string';
}
