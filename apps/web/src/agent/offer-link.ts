/*
 * The server tells the secret of a link once and keeps only its hash. This tab remembers it, so that
 * the agent can come back to the page, and forgets it when it is closed.
 */

const keyOf = (policyId: string) => `offer-link:${policyId}`;

interface Remembered {
  /** Tells the link of this offer from that of an earlier one. */
  sentAt: string;
  token: string;
}

export function rememberLink(policyId: string, link: Remembered) {
  sessionStorage.setItem(keyOf(policyId), JSON.stringify(link));
}

/** The address for the client. The secret is after the #, so it never reaches a server's log. */
export function linkOf(policyId: string, sentAt: string): string | null {
  const stored = sessionStorage.getItem(keyOf(policyId));
  if (!stored) return null;
  const link = JSON.parse(stored) as Remembered;
  return link.sentAt === sentAt ? `${location.origin}/offer#${link.token}` : null;
}
