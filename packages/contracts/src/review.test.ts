import { describe, expect, it } from 'vitest';

import { acceptRequestSchema, revisionQuerySchema } from './index.js';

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
