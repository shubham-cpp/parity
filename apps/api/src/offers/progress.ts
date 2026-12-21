import type { Offer } from '@parity/contracts';

import { stateOf } from '../cases/cases.js';
import type { StoredOffer } from '../database/models.js';

/** What both sides may know about how far an offer is. */
export function progressOf(
  offer: StoredOffer,
): Pick<Offer, 'state' | 'signature' | 'sentBack' | 'bound'> {
  const { signature, sentBack, bound } = offer;
  return {
    state: stateOf(offer),
    signature: signature
      ? {
          name: signature.name,
          fingerprint: signature.fingerprint,
          acknowledged: signature.acknowledged,
          at: signature.at.toISOString(),
        }
      : null,
    sentBack: sentBack ? { ...sentBack, at: sentBack.at.toISOString() } : null,
    bound: bound ? { ...bound, at: bound.at.toISOString() } : null,
  };
}
