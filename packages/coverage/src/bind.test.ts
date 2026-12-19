import { describe, expect, it } from 'vitest';
import {
  blocksBinding,
  canBeAccepted,
  canBind,
  compare,
  fingerprint,
  hasText,
  itemIds,
  type Acceptance,
  type BindBlock,
  type Business,
  type Finding,
  type ItemId,
  type Policy,
  type Review,
} from './index.js';
import { policyWith, stated } from './test-policy.js';

const current = policyWith({ cyber: { status: 'not_included' } });
const quote = policyWith({ spoilage: stated(10_000_00), cyber: stated(25_000_00) });

/** A review of real findings, with every loss in `accept` accepted as it stands. */
function reviewOf(
  quoted: Policy,
  accept: ItemId[] = [],
  now: Policy = current,
  business: Business = { keepsPerishableStock: true },
): Review {
  const findings = compare(now, quoted, business);
  const accepted: Partial<Record<ItemId, Acceptance>> = {};
  for (const finding of findings) {
    const { itemId } = finding;
    if (accept.includes(itemId)) accepted[itemId] = { reason: 'Agreed by phone.', finding };
  }
  return { carrierId: 'northgale', premiumCents: 2_576_00, findings, accepted };
}

/** What the owner does: ticks every accepted loss and signs what they see. */
const sign = (review: Review) => ({
  ...review,
  signature: {
    name: 'June Park',
    fingerprint: fingerprint(review),
    acknowledged: Object.keys(review.accepted) as ItemId[],
  },
});

const unsigned = reviewOf(quote, ['spoilage']);
const ready = sign(unsigned);
const { signature } = ready;
/** The one acceptance in `ready`, with another reason. */
const because = (reason: string): Review['accepted'] => {
  const finding = unsigned.findings.find(({ itemId }) => itemId === 'spoilage');
  if (!finding) throw new Error('Expected a finding');
  return { spoilage: { reason, finding } };
};
const silent = policyWith({ business_income_waiting_period: { status: 'unknown' } });

const blocksFor = (review: Review): BindBlock[] => {
  const decision = canBind(review);
  return decision.allowed ? [] : decision.blocks;
};

describe('blocksBinding', () => {
  it.each(['lost', 'reduced', 'unclear'] as const)('%s blocks', (result) => {
    expect(blocksBinding(result)).toBe(true);
  });
  it.each(['gained', 'improved', 'same', 'not_applicable'] as const)('%s passes', (result) => {
    expect(blocksBinding(result)).toBe(false);
  });
  it.each(['', 'toString', 'restored', undefined])('anything else blocks: %s', (result) => {
    expect(blocksBinding(result as never)).toBe(true);
  });
});

describe('hasText', () => {
  it.each(['June Park', 'José', '王小明', 'محمد', 'प्रिया', '\u200BLi\u200B', '5 trips'])(
    '%s',
    (text) => {
      expect(hasText(text)).toBe(true);
    },
  );
  it.each([
    ['nothing', ''],
    ['spaces', ' \t\u00A0\u3000'],
    ['a zero width space', '\u200B'],
    ['joiners and direction marks', '\u200C\u200D\u200E\u2060\uFEFF'],
    ['a soft hyphen', '\u00AD'],
    ['Hangul fillers, which count as letters', '\u3164\u115F\uFFA0'],
    ['a blank Braille cell', '\u2800'],
    ['a control character', '\u0001'],
    ['punctuation', '...'],
  ])('not %s', (_, text) => {
    expect(hasText(text)).toBe(false);
  });
});

describe('canBind', () => {
  it('allows binding when every loss is accepted, acknowledged and signed for', () => {
    expect(canBind(ready)).toEqual({ allowed: true });
  });

  it('allows a current value that the policy does not say, once it is accepted like a loss', () => {
    const item = 'business_income_waiting_period';
    const review = reviewOf(policyWith({}), [item], silent);
    expect(blocksFor(sign(reviewOf(policyWith({}), [], silent)))).toEqual([
      { rule: 'loss_not_resolved', itemId: item },
    ]);
    expect(blocksFor(review)).toEqual([
      { rule: 'loss_not_acknowledged', itemId: item },
      { rule: 'not_signed' },
    ]);
    expect(canBind(sign(review))).toEqual({ allowed: true });
  });

  it('needs no acceptance when coverage was restored, but still needs a signature', () => {
    expect(blocksFor(reviewOf(current))).toEqual([{ rule: 'not_signed' }]);
    expect(canBind(sign(reviewOf(current)))).toEqual({ allowed: true });
  });

  it.each<[string, Review, BindBlock[]]>([
    [
      'a reduction nobody resolved',
      sign(reviewOf(quote)),
      [{ rule: 'loss_not_resolved', itemId: 'spoilage' }],
    ],
    [
      'a loss nobody resolved',
      sign(reviewOf(policyWith({ water_backup: { status: 'not_included' } }))),
      [{ rule: 'loss_not_resolved', itemId: 'water_backup' }],
    ],
    [
      'an acceptance without a reason',
      sign({ ...unsigned, accepted: because(' ') }),
      [{ rule: 'loss_not_resolved', itemId: 'spoilage' }],
    ],
    [
      'an invisible reason',
      sign({ ...unsigned, accepted: because('\u200B') }),
      [{ rule: 'loss_not_resolved', itemId: 'spoilage' }],
    ],
    [
      'an unclear value, even if someone accepted it',
      sign(reviewOf(policyWith({ cyber: { status: 'unknown' } }), ['cyber'])),
      [{ rule: 'value_unclear', itemId: 'cyber' }],
    ],
    [
      'a value that neither policy says, even if someone accepted it',
      sign(reviewOf(silent, ['business_income_waiting_period'], silent)),
      [{ rule: 'value_unclear', itemId: 'business_income_waiting_period' }],
    ],
    [
      'an item that was never compared',
      sign({ ...unsigned, findings: unsigned.findings.filter((f) => f.itemId !== 'contents') }),
      [{ rule: 'value_unclear', itemId: 'contents' }],
    ],
    [
      'a missing item hidden by a duplicate',
      sign({
        ...unsigned,
        findings: unsigned.findings.map((finding) =>
          finding.itemId === 'contents' ? { ...finding, itemId: 'medical_expenses' } : finding,
        ),
      }),
      [{ rule: 'value_unclear', itemId: 'contents' }],
    ],
    [
      'a result it does not recognise',
      sign({
        ...unsigned,
        findings: unsigned.findings.map((finding) =>
          finding.itemId === 'contents' ? { ...finding, result: 'pending' as never } : finding,
        ),
      }),
      [{ rule: 'value_unclear', itemId: 'contents' }],
    ],
    [
      'an accepted loss the owner did not acknowledge',
      { ...ready, signature: { ...signature, acknowledged: [] } },
      [{ rule: 'loss_not_acknowledged', itemId: 'spoilage' }],
    ],
    [
      'no signature',
      unsigned,
      [{ rule: 'loss_not_acknowledged', itemId: 'spoilage' }, { rule: 'not_signed' }],
    ],
    [
      'a signature without a name',
      { ...ready, signature: { ...signature, name: ' ' } },
      [{ rule: 'not_signed' }],
    ],
    [
      'an invisible name',
      { ...ready, signature: { ...signature, name: '\u200B' } },
      [{ rule: 'not_signed' }],
    ],
    [
      'a signature for something else',
      { ...ready, premiumCents: 2_577_00 },
      [{ rule: 'signature_outdated' }],
    ],
  ])('is blocked by %s', (_name, review, blocks) => {
    expect(blocksFor(review)).toEqual(blocks);
  });

  it.each([NaN, Infinity, -1, 2_576_00.5])('is blocked by a premium of %d', (premiumCents) => {
    expect(blocksFor(sign({ ...unsigned, premiumCents }))).toEqual([{ rule: 'premium_invalid' }]);
  });

  it('lists everything that blocks at once', () => {
    const after = reviewOf(
      { ...quote, each_occurrence: { status: 'unknown' }, contents: stated(1_00) },
      ['spoilage'],
    );
    expect(blocksFor({ ...after, signature: { ...signature, acknowledged: [] } })).toEqual([
      { rule: 'loss_not_resolved', itemId: 'contents' },
      { rule: 'loss_not_acknowledged', itemId: 'spoilage' },
      { rule: 'value_unclear', itemId: 'each_occurrence' },
      { rule: 'signature_outdated' },
    ]);
  });
});

describe('a signature only counts for exactly what was signed', () => {
  it.each<[string, Review]>([
    ['another carrier', { ...ready, carrierId: 'ferrowick' }],
    ['another premium', { ...ready, premiumCents: 2_576_01 }],
    [
      'a quote value that got better',
      { ...ready, ...reviewOf({ ...quote, cyber: stated(9) }, ['spoilage']) },
    ],
    [
      'a corrected current policy',
      {
        ...ready,
        ...reviewOf(quote, ['spoilage'], { ...current, medical_expenses: stated(4_000_00) }),
      },
    ],
    ['a corrected business answer', { ...ready, ...reviewOf(quote, ['spoilage'], current, {}) }],
    ['another reason', { ...ready, accepted: because('Other.') }],
  ])('%s', (_, review) => {
    expect(blocksFor(review)).toEqual([{ rule: 'signature_outdated' }]);
  });

  it('a corrected current value that leaves every result as it was', () => {
    const better = { ...quote, medical_expenses: stated(10_000_00) };
    const corrected = { ...current, medical_expenses: stated(4_000_00) };
    const before = sign(reviewOf(better, ['spoilage']));
    const after = { ...before, ...reviewOf(better, ['spoilage'], corrected) };
    expect(after.findings.map(({ result }) => result)).toEqual(
      before.findings.map(({ result }) => result),
    );
    expect(blocksFor(after)).toEqual([{ rule: 'signature_outdated' }]);
  });

  it('never reads two different reviews as the same text', () => {
    const [first, second] = ready.findings;
    if (!first || !second) throw new Error('Expected findings');
    const print = (findings: object[]) =>
      fingerprint({ ...unsigned, findings: findings as Review['findings'] });
    // The number 5 and the text "5".
    expect(print([{ ...first, quote: { status: 'stated', value: '5' } }])).not.toBe(
      print([{ ...first, quote: stated(5) }]),
    );
    // One finding whose reason spells out the rest of it and the whole of the next one.
    const values = ({ current, quote }: typeof first) =>
      [current, quote].map((value) =>
        value.status === 'stated' ? `stated,${String(value.value)}` : value.status,
      );
    for (const separator of ['|', ',', '\n']) {
      const { itemId, result, materiality, reason } = second;
      const spelled = [first.reason, ...values(first), itemId, result, materiality, reason];
      expect(
        print([{ ...second, itemId: first.itemId, reason: spelled.join(separator) }]),
      ).not.toBe(print([first, second]));
    }
  });

  it('stays valid when the same content arrives in another order', () => {
    const backwards = <T extends object>(value: T) =>
      Object.fromEntries(Object.entries(value).reverse()) as T;
    const reordered: Review = backwards({
      ...ready,
      findings: ready.findings
        .map((finding) =>
          backwards({
            ...finding,
            current: backwards(finding.current),
            quote: backwards(finding.quote),
          }),
        )
        .reverse(),
      accepted: { spoilage: backwards(because('Agreed by phone.').spoilage ?? {}) as Acceptance },
    });
    expect(canBind(reordered)).toEqual({ allowed: true });
  });
});

describe('canBeAccepted', () => {
  it.each([
    ['lost', { status: 'not_included' }, true],
    ['reduced', stated(10_000_00), true],
    ['unclear', { status: 'unknown' }, false],
    ['same', stated(50_000_00), false],
    ['improved', stated(60_000_00), false],
  ] as const)('%s: %j', (result, spoilage, expected) => {
    const findings = compare(current, policyWith({ spoilage }), {});
    const finding = findings.find(({ itemId }) => itemId === 'spoilage');
    expect(finding).toMatchObject({ result });
    expect(finding && canBeAccepted(finding)).toBe(expected);
  });
});

describe('an acceptance only counts for what it was given for', () => {
  const withSpoilage = (change: Partial<Finding>): Review => ({
    ...unsigned,
    findings: unsigned.findings.map((finding) =>
      finding.itemId === 'spoilage' ? { ...finding, ...change } : finding,
    ),
  });

  it.each<[string, Review]>([
    ['the quote got worse', reviewOf({ ...quote, spoilage: stated(5_000_00) })],
    [
      'the current value was corrected',
      reviewOf(quote, [], { ...current, spoilage: stated(75_000_00) }),
    ],
    ['the coverage is now gone', reviewOf({ ...quote, spoilage: { status: 'not_included' } })],
    ['it now matters less, for another reason', reviewOf(quote, [], current, {})],
    ['only how much it matters changed', withSpoilage({ materiality: 'low' })],
    ['only the reason it matters changed', withSpoilage({ reason: 'Another reason.' })],
  ])('%s', (_, changed) => {
    // Even freshly signed, the old acceptance does not carry over.
    const review = sign({ ...changed, accepted: ready.accepted });
    expect(blocksFor(review)).toContainEqual({ rule: 'loss_not_resolved', itemId: 'spoilage' });
  });
});

it('compares every item in the fixture', () => {
  expect(ready.findings).toHaveLength(itemIds.length);
});
