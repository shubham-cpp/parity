import { compare, fingerprint, itemIds, type Review } from '@parity/coverage';
import { describe, expect, it } from 'vitest';
import { acceptancesSchema, policySchema, signatureSchema, suppliedValuesSchema } from './index.js';

const stated = (value: unknown) => ({ status: 'stated', value });

describe('suppliedValuesSchema', () => {
  it.each<[unknown, boolean]>([
    [{}, true],
    [{ hired_non_owned_auto: stated(1_000_000_00) }, true],
    [{ hired_non_owned_auto: stated('a lot') }, false],
    [{ earthquake: stated(1) }, false],
  ])('%j: %s', (values, expected) => {
    expect(suppliedValuesSchema.safeParse(values).success).toBe(expected);
  });
});

describe('acceptancesSchema', () => {
  const spoilage = {
    reason: 'Stock is never above $10,000.',
    current: stated(50_000_00),
    quote: stated(10_000_00),
  };

  it('accepts a loss with its reason and values, and trims the reason', () => {
    expect(acceptancesSchema.parse({})).toEqual({});
    const padded = { spoilage: { ...spoilage, reason: ` ${spoilage.reason} ` } };
    expect(acceptancesSchema.parse(padded)).toEqual({ spoilage });
  });

  it.each<[string, unknown]>([
    ['a blank reason', { spoilage: { ...spoilage, reason: '  ' } }],
    ['an invisible reason', { spoilage: { ...spoilage, reason: '\u200B' } }],
    ['a very long reason', { spoilage: { ...spoilage, reason: 'x'.repeat(501) } }],
    ['no values', { spoilage: { reason: 'Fine.' } }],
    ['a value of another item', { spoilage: { ...spoilage, quote: stated('replacement_cost') } }],
    ['an extra field', { spoilage: { ...spoilage, approved: true } }],
    ['an item it does not know', { earthquake: spoilage }],
  ])('rejects %s', (_, accepted) => {
    expect(acceptancesSchema.safeParse(accepted).success).toBe(false);
  });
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
    const value = { status: 'stated', value: 1_000_000_000_00 } as const;
    const reason = `a${'\u0001'.repeat(499)}`; // takes six characters each in JSON
    const review: Review = {
      carrierId: 'northgale',
      premiumCents: 1_000_000_000_00,
      findings: compare(policy, policy, {}),
      accepted: Object.fromEntries(
        itemIds.map((itemId) => [itemId, { reason, current: value, quote: value }]),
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
