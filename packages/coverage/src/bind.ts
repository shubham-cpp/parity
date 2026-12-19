import { itemIds, type ItemId, type Value } from './catalogue.js';
import { blocksBinding, type Finding } from './compare.js';

export interface Review {
  carrierId: string;
  premiumCents: number;
  /**
   * The latest comparison. Restoring cover means adding an endorsement, quoting again and comparing
   * again, so a restored item is simply no longer `lost` or `reduced` here.
   */
  findings: readonly Finding[];
  /** Losses the client is asked to accept. */
  accepted: { readonly [I in ItemId]?: Acceptance | undefined };
  signature?: Signature;
}

export interface Acceptance {
  /** The agent's reason, shown to the owner. */
  reason: string;
  /** The finding's values when it was accepted. If either changes, the acceptance stops counting. */
  current: Value;
  quote: Value;
}

export interface Signature {
  name: string;
  /** `fingerprint` of the review the owner saw. */
  fingerprint: string;
  /** The accepted losses the owner ticked. */
  acknowledged: readonly ItemId[];
}

export type BindBlock =
  | { rule: 'premium_invalid' }
  | { rule: 'loss_not_resolved'; itemId: ItemId }
  | { rule: 'value_unclear'; itemId: ItemId }
  | { rule: 'loss_not_acknowledged'; itemId: ItemId }
  | { rule: 'not_signed' }
  | { rule: 'signature_outdated' };

export type BindDecision = { allowed: true } | { allowed: false; blocks: BindBlock[] };

/**
 * Whether the new policy may be bound and, if not, everything that still has to be done.
 *
 * It trusts that the review is true. When binding, the server must quote and compare again from the
 * stored policy and answers, and pass that in. A changed answer, such as 80 employees instead of 8,
 * shows up here only if it changes the premium or a finding.
 */
export function canBind(review: Review): BindDecision {
  const { premiumCents, findings, accepted, signature } = review;
  const blocks: BindBlock[] = [];

  if (!Number.isSafeInteger(premiumCents) || premiumCents < 0) {
    blocks.push({ rule: 'premium_invalid' });
  }

  for (const finding of findings) {
    const { itemId, result } = finding;
    if (!blocksBinding(result)) continue;
    if (result !== 'lost' && result !== 'reduced') blocks.push({ rule: 'value_unclear', itemId });
    else if (!isAccepted(finding, accepted[itemId])) {
      blocks.push({ rule: 'loss_not_resolved', itemId });
    } else if (!signature?.acknowledged.includes(itemId)) {
      blocks.push({ rule: 'loss_not_acknowledged', itemId });
    }
  }

  // An item nobody compared is not an item without a problem.
  const compared = new Set(findings.map(({ itemId }) => itemId));
  for (const itemId of itemIds) {
    if (!compared.has(itemId)) blocks.push({ rule: 'value_unclear', itemId });
  }

  if (!signature || !hasText(signature.name)) blocks.push({ rule: 'not_signed' });
  else if (signature.fingerprint !== fingerprint(review)) {
    blocks.push({ rule: 'signature_outdated' });
  }

  return blocks.length === 0 ? { allowed: true } : { allowed: false, blocks };
}

/**
 * Everything the owner agrees to, as one string. Two reviews have the same fingerprint only when they
 * say the same thing, so a signature cannot outlive a change, whoever made it.
 */
export function fingerprint({
  carrierId,
  premiumCents,
  findings,
  accepted,
}: Omit<Review, 'signature'>): string {
  // Lists in a fixed order, because the order of object keys and findings must not matter.
  return JSON.stringify([
    carrierId,
    premiumCents,
    findings
      .map(({ itemId, result, materiality, reason, current, quote }) =>
        JSON.stringify([itemId, result, materiality, reason, plain(current), plain(quote)]),
      )
      .sort(),
    itemIds.map((itemId) => {
      const acceptance = accepted[itemId];
      return acceptance
        ? [itemId, acceptance.reason, plain(acceptance.current), plain(acceptance.quote)]
        : null;
    }),
  ]);
}

/**
 * Whether a name or reason says anything: at least one letter or digit, in any script. Some invisible
 * characters, such as the Hangul filler, count as letters, so those are taken out.
 */
export const hasText = (text: string) =>
  /[[\p{L}\p{N}]--\p{Default_Ignorable_Code_Point}]/v.test(text);

const plain = (value: Value) =>
  value.status === 'stated' ? [value.status, value.value] : [value.status];

function isAccepted(finding: Finding, acceptance: Acceptance | undefined): boolean {
  if (!acceptance || !hasText(acceptance.reason)) return false;
  const values = (of: Pick<Finding, 'current' | 'quote'>) =>
    JSON.stringify([plain(of.current), plain(of.quote)]);
  return values(finding) === values(acceptance);
}
