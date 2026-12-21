import { itemIds } from '@parity/coverage';
import { describe, expect, it } from 'vitest';

import { refuseRequestSchema, signRequestSchema } from './index.js';

describe('signRequestSchema', () => {
  const signature = {
    name: 'June Park',
    fingerprint: 'a1'.repeat(32),
    acknowledged: ['spoilage'],
    agreed: true,
  };

  it('accepts a signature', () => {
    expect(signRequestSchema.parse({ ...signature, name: ' June Park ' })).toEqual(signature);
  });

  it.each(['José', '王小明', 'محمد', 'प्रिया', 'Νίκος'])('accepts the name %s', (name) => {
    expect(signRequestSchema.safeParse({ ...signature, name }).success).toBe(true);
  });

  it.each<[string, object]>([
    ['one string instead of a list', { acknowledged: 'spoilage_deductible' }],
    ['an item it does not know', { acknowledged: ['earthquake'] }],
    ['more items than there are', { acknowledged: [...itemIds, 'spoilage'] }],
    ['a blank name', { name: ' ' }],
    ['an invisible name', { name: '\u200B\u3164' }],
    ['a very long name', { name: 'x'.repeat(101) }],
    ['no fingerprint', { fingerprint: '' }],
    ['something else as a fingerprint', { fingerprint: { $ne: null } }],
    ['no agreement', { agreed: false }],
    ['a missing agreement', { agreed: undefined }],
    ['an extra field', { signedAt: 'today' }],
  ])('rejects %s', (_, change) => {
    expect(signRequestSchema.safeParse({ ...signature, ...change }).success).toBe(false);
  });
});

describe('refuseRequestSchema', () => {
  it.each<[object, boolean]>([
    [{ items: ['water_backup'], note: null }, true],
    [{ items: [], note: 'Please call me.' }, true],
    [{ items: [], note: null }, false],
    [{ items: [], note: ' \u200B ' }, false],
    [{ items: ['water_backup'], note: 'x'.repeat(501) }, false],
    [{ items: ['water_backup'] }, false],
  ])('%j: %s', (request, expected) => {
    expect(refuseRequestSchema.safeParse(request).success).toBe(expected);
  });
});
