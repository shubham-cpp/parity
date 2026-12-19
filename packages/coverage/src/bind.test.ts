import { describe, expect, it } from 'vitest';
import {
  canBind,
  itemIds,
  type BindBlock,
  type Finding,
  type ItemId,
  type Result,
  type Review,
} from './index.js';

const findingsWith = (results: Partial<Record<ItemId, Result>>): Finding[] =>
  itemIds.map((itemId) => ({
    itemId,
    result: results[itemId] ?? 'same',
    materiality: 'medium',
    reason: 'Why it matters.',
    current: { status: 'unknown' },
    quote: { status: 'unknown' },
  }));

const signature = { name: 'June Park', version: 3, acknowledged: ['spoilage'] as ItemId[] };

/** One loss, accepted, acknowledged and signed at the current version. */
const ready: Review = {
  findings: findingsWith({ spoilage: 'reduced', cyber: 'gained', medical_expenses: 'improved' }),
  accepted: { spoilage: { reason: 'The client has a backup generator.' } },
  version: 3,
  signature,
};
const { signature: _, ...unsigned } = ready;

describe('canBind', () => {
  it('allows binding when every loss is accepted, acknowledged and signed for', () => {
    expect(canBind(ready)).toEqual({ allowed: true });
  });

  it('needs no acceptance when cover was restored, but still needs a signature', () => {
    const restored = { ...unsigned, findings: findingsWith({}), accepted: {} };
    expect(canBind(restored)).toEqual({ allowed: false, blocks: [{ rule: 'not_signed' }] });
    expect(canBind({ ...restored, signature })).toEqual({ allowed: true });
  });

  it.each<[string, Review, BindBlock[]]>([
    [
      'a reduction nobody resolved',
      { ...ready, accepted: {} },
      [{ rule: 'loss_not_resolved', itemId: 'spoilage' }],
    ],
    [
      'a loss nobody resolved',
      { ...ready, findings: findingsWith({ cyber: 'lost' }) },
      [{ rule: 'loss_not_resolved', itemId: 'cyber' }],
    ],
    [
      'an acceptance without a reason',
      { ...ready, accepted: { spoilage: { reason: ' ' } } },
      [{ rule: 'loss_not_resolved', itemId: 'spoilage' }],
    ],
    [
      'an unclear value, even if someone accepted it',
      {
        ...ready,
        findings: findingsWith({ cyber: 'unclear' }),
        accepted: { cyber: { reason: 'Looks fine.' } },
        signature: { ...signature, acknowledged: ['cyber'] },
      },
      [{ rule: 'value_unclear', itemId: 'cyber' }],
    ],
    [
      'an item that was never compared',
      { ...ready, findings: ready.findings.filter(({ itemId }) => itemId !== 'contents') },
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
      'a signature for an earlier version',
      { ...ready, version: 4 },
      [{ rule: 'signature_outdated', signedVersion: 3, currentVersion: 4 }],
    ],
    [
      'a signature for a version that does not exist yet',
      { ...ready, version: 2 },
      [{ rule: 'signature_outdated', signedVersion: 3, currentVersion: 2 }],
    ],
  ])('is blocked by %s', (_name, review, blocks) => {
    expect(canBind(review)).toEqual({ allowed: false, blocks });
  });

  it('lists everything that blocks at once', () => {
    const review: Review = {
      ...ready,
      findings: findingsWith({
        each_occurrence: 'unclear',
        contents: 'lost',
        spoilage: 'reduced',
        water_backup: 'lost',
      }),
      accepted: { spoilage: { reason: 'Agreed.' }, water_backup: { reason: 'No basement.' } },
      version: 5,
    };
    expect(canBind(review)).toEqual({
      allowed: false,
      blocks: [
        { rule: 'value_unclear', itemId: 'each_occurrence' },
        { rule: 'loss_not_resolved', itemId: 'contents' },
        { rule: 'loss_not_acknowledged', itemId: 'water_backup' },
        { rule: 'signature_outdated', signedVersion: 3, currentVersion: 5 },
      ],
    });
  });
});
