import type { ClientOffer, Offer, OfferItem, OfferView, Snapshot } from '@parity/contracts';
import type { Finding } from '@parity/coverage';

/* An offer as the API sends it, for the tests of both sides. */

const stated = (value: number) => ({ status: 'stated', value }) as const;
const notIncluded = { status: 'not_included' } as const;

export function offerItem(
  finding: Pick<Finding, 'itemId' | 'result' | 'current' | 'quote'>,
  acceptedBecause: string | null = null,
): OfferItem {
  return {
    finding: { materiality: 'medium', reason: `Reason about ${finding.itemId}.`, ...finding },
    currentFrom: 'policy',
    quoteFrom: 'carrier',
    acceptedBecause,
  };
}

export const items = {
  water: offerItem(
    {
      itemId: 'water_backup',
      result: 'lost',
      current: stated(2_500_000),
      quote: notIncluded,
    },
    'Nothing is kept below ground.',
  ),
  deductible: offerItem(
    {
      itemId: 'property_deductible',
      result: 'reduced',
      current: stated(100_000),
      quote: stated(250_000),
    },
    'You can pay that yourself.',
  ),
  waiting: offerItem(
    {
      itemId: 'business_income_waiting_period',
      result: 'unclear',
      current: { status: 'unknown' },
      quote: stated(72),
    },
    'The old policy is silent.',
  ),
  cyber: offerItem({
    itemId: 'cyber',
    result: 'gained',
    current: notIncluded,
    quote: stated(2_500_000),
  }),
  spoilage: offerItem({
    itemId: 'spoilage',
    result: 'same',
    current: stated(5_000_000),
    quote: stated(5_000_000),
  }),
};

export const snapshot: Snapshot = {
  policyId: 'p1',
  policySha256: 'a'.repeat(64),
  business: 'Juniper Street Bakery',
  carrier: { id: 'northgale', name: 'Northgale' },
  premiumCents: 290_100,
  currentPremiumCents: 347_600,
  breakdown: [{ label: 'Base price', amountCents: 290_100 }],
  endorsements: [],
  items: [items.water, items.deductible, items.cyber, items.spoilage],
  answers: [{ id: 'employees', text: 'How many people?', type: 'count', answer: 8 }],
  statement: 'I have read what changes.',
  sentAt: '2026-12-19T12:00:00.000Z',
};

const at = '2026-12-19T13:00:00.000Z';
export const answers = {
  signature: {
    name: 'Maria Lopez',
    acknowledged: ['property_deductible', 'water_backup'] as const,
    at,
  },
  sentBack: { items: ['water_backup'] as const, note: 'We had a flood.', at },
  bound: { policyNumber: 'DEMO-12345678', at },
};

const progress = { state: 'opened', signature: null, sentBack: null, bound: null } as const;
const expiresAt = '2026-12-20T12:00:00.000Z';

export const clientOffer = (changes: Partial<ClientOffer> = {}): ClientOffer => ({
  snapshot,
  fingerprint: 'f'.repeat(64),
  ...progress,
  expiresAt,
  ...changes,
});

/** Signed, as the server says it. */
export const signedByClient = {
  state: 'signed',
  signature: { ...answers.signature, acknowledged: [...answers.signature.acknowledged] },
} satisfies Partial<ClientOffer>;
export const sentBackByClient = {
  state: 'sent_back',
  sentBack: { ...answers.sentBack, items: [...answers.sentBack.items] },
} satisfies Partial<ClientOffer>;

export function offerView(changes: Partial<Offer> = {}, revision = 20): OfferView {
  const offer: Offer = {
    snapshot,
    ...progress,
    openedAt: at,
    blocks: ['not_signed'],
    ...changes,
  };
  return {
    policyId: 'p1',
    title: 'Juniper Street Bakery',
    expiresAt,
    revision,
    currentPremiumCents: snapshot.currentPremiumCents,
    sent: { carrierId: 'northgale', state: offer.state },
    offer,
  };
}
