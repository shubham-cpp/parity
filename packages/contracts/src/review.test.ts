import { compare, fingerprint, itemIds, type Review } from '@parity/coverage';
import { describe, expect, it } from 'vitest';
import {
  acceptRequestSchema,
  policySchema,
  revisionQuerySchema,
  signatureSchema,
} from './index.js';

describe('acceptRequestSchema', () => {
  it('trims the reason', () => {
    const reason = 'No cellar.';
    expect(acceptRequestSchema.parse({ reason: `  ${reason} ` })).toEqual({ reason });
  });

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['a short reason', { reason: 'Is fine.' }],
    ['a short reason with spaces around it', { reason: '   Is fine.   ' }],
    ['a reason without a letter or number', { reason: '.'.repeat(20) }],
    ['an invisible reason', { reason: '\u200B'.repeat(20) }],
    ['a very long reason', { reason: 'x'.repeat(501) }],
    ['an extra field', { reason: 'No cellar here.', approved: true }],
  ])('rejects %s', (_, request) => {
    expect(acceptRequestSchema.safeParse(request).success).toBe(false);
  });
});

it.each<[unknown, number | undefined]>([
  ['0', 0],
  ['41', 41],
  ['-1', undefined],
  ['1.5', undefined],
  ['', undefined],
  ['9'.repeat(10), undefined],
  [undefined, undefined],
  [['1', '2'], undefined],
])('revisionQuerySchema reads %j as %s', (query, revision) => {
  expect(revisionQuerySchema.safeParse(query).data).toBe(revision);
});

describe('signatureSchema', () => {
  const signature = { name: 'June Park', fingerprint: '["northgale"]', acknowledged: ['spoilage'] };

  it('accepts a signature', () => {
    expect(signatureSchema.parse(signature)).toEqual(signature);
  });

  it.each(['José', '王小明', 'محمد', 'प्रिया', 'Νίκος'])('accepts the name %s', (name) => {
    expect(signatureSchema.safeParse({ ...signature, name }).success).toBe(true);
  });

  it('has room for the longest fingerprint', () => {
    // Every item reduced and accepted with the longest reason allowed.
    const policy = policySchema.parse(
      Object.fromEntries(itemIds.map((itemId) => [itemId, { status: 'unknown' }])),
    );
    const findings = compare(policy, policy, {});
    const reason = `a${'\u0001'.repeat(499)}`; // takes six characters each in JSON
    const review: Review = {
      carrierId: 'northgale',
      premiumCents: 1_000_000_000_00,
      findings,
      accepted: Object.fromEntries(
        findings.map((finding) => [finding.itemId, { reason, finding }]),
      ),
    };
    const longest = { ...signature, fingerprint: fingerprint(review), acknowledged: itemIds };
    expect(signatureSchema.safeParse(longest).success).toBe(true);
  });

  it.each<[string, object]>([
    ['one string instead of a list', { acknowledged: 'spoilage_deductible' }],
    ['an item it does not know', { acknowledged: ['earthquake'] }],
    ['more items than there are', { acknowledged: [...itemIds, 'spoilage'] }],
    ['a blank name', { name: ' ' }],
    ['an invisible name', { name: '\u200B\u3164' }],
    ['a very long name', { name: 'x'.repeat(101) }],
    ['no fingerprint', { fingerprint: '' }],
    ['an endless fingerprint', { fingerprint: 'x'.repeat(100_001) }],
    ['an extra field', { signedAt: 'today' }],
  ])('rejects %s', (_, change) => {
    expect(signatureSchema.safeParse({ ...signature, ...change }).success).toBe(false);
  });
});
