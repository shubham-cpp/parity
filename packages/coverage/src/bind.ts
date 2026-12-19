import { itemIds, type ItemId } from './catalogue.js';
import type { Finding } from './compare.js';

export interface Review {
  /**
   * The latest comparison. Restoring cover means adding an endorsement, quoting again and comparing
   * again, so a restored item is simply no longer `lost` or `reduced` here.
   */
  findings: readonly Finding[];
  /** Losses the client is asked to accept, with the agent's reason. */
  accepted: Readonly<Partial<Record<ItemId, { reason: string }>>>;
  /** Goes up whenever the quote or an acceptance changes. */
  version: number;
  signature?: Signature;
}

export interface Signature {
  name: string;
  /** The review version the owner saw. */
  version: number;
  /** The accepted losses the owner ticked. */
  acknowledged: readonly ItemId[];
}

export type BindBlock =
  | { rule: 'loss_not_resolved'; itemId: ItemId }
  | { rule: 'value_unclear'; itemId: ItemId }
  | { rule: 'loss_not_acknowledged'; itemId: ItemId }
  | { rule: 'not_signed' }
  | { rule: 'signature_outdated'; signedVersion: number; currentVersion: number };

export type BindDecision = { allowed: true } | { allowed: false; blocks: BindBlock[] };

/** Whether the new policy may be bound and, if not, everything that still has to be done. */
export function canBind({ findings, accepted, version, signature }: Review): BindDecision {
  const blocks: BindBlock[] = [];

  for (const { itemId, result } of findings) {
    if (result === 'unclear') blocks.push({ rule: 'value_unclear', itemId });
    if (result !== 'lost' && result !== 'reduced') continue;
    if (!accepted[itemId]?.reason.trim()) blocks.push({ rule: 'loss_not_resolved', itemId });
    else if (!signature?.acknowledged.includes(itemId)) {
      blocks.push({ rule: 'loss_not_acknowledged', itemId });
    }
  }

  // An item nobody compared is not an item without a problem.
  const compared = new Set(findings.map(({ itemId }) => itemId));
  for (const itemId of itemIds) {
    if (!compared.has(itemId)) blocks.push({ rule: 'value_unclear', itemId });
  }

  if (!signature?.name.trim()) blocks.push({ rule: 'not_signed' });
  else if (signature.version !== version) {
    blocks.push({
      rule: 'signature_outdated',
      signedVersion: signature.version,
      currentVersion: version,
    });
  }

  return blocks.length === 0 ? { allowed: true } : { allowed: false, blocks };
}
