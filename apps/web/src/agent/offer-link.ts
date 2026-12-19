/*
 * The server tells the secret of a link once and keeps only its hash. This tab remembers it, so that
 * the agent can come back to the page, and forgets it when it is closed.
 */

import { recall, remember } from '../tab-storage';

/** For a browser that stores nothing. Then a reload loses the link, and the page says so. */
const links = new Map<string, Remembered>();

const keyOf = (policyId: string) => `offer-link:${policyId}`;

interface Remembered {
  /** Tells the link of this offer from that of an earlier one. */
  sentAt: string;
  token: string;
}

export function rememberLink(policyId: string, link: Remembered) {
  links.set(policyId, link);
  remember(keyOf(policyId), JSON.stringify(link));
}

/** The address for the client. The secret is after the #, so it never reaches a server's log. */
export function linkOf(policyId: string, sentAt: string): string | null {
  const stored = recall(keyOf(policyId));
  const link = links.get(policyId) ?? (stored ? (JSON.parse(stored) as Remembered) : null);
  return link?.sentAt === sentAt ? `${location.origin}/offer#${link.token}` : null;
}
