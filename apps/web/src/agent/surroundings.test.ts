import { expect, it } from 'vitest';

import { surroundingsOf } from './surroundings';

const pages = [
  'Section I. Property\nSpoilage $50,000\nWater backup $25,000\nPage 1 of 2',
  'Juniper Street Bakery\nSpoilage has been removed at your request.\nSection II. Liability',
];
/** The source with these words, as texts. */
function around(words: string) {
  const page = pages.findIndex((text) => text.includes(words));
  const start = pages[page]?.indexOf(words) ?? 0;
  const found = surroundingsOf(pages, { page: page + 1, start, end: start + words.length });
  const texts = (lines: { text: string }[]) => lines.map(({ text }) => text);
  return {
    heading: found.heading,
    before: texts(found.before),
    lines: texts(found.lines),
    after: texts(found.after),
  };
}

it('shows the whole line, the lines around it and the numbered heading above', () => {
  expect(around('$50,000')).toEqual({
    heading: 'Section I. Property',
    before: ['Section I. Property'],
    lines: ['Spoilage $50,000'],
    after: ['Water backup $25,000'],
  });
});

it('names the part that the source is in, also when a part without a number begins', () => {
  const policy = [
    'Section II. Liability\nLimit per occurrence $1,000,000\nPage 1 of 4',
    'Harbor Mutual Policy\nMedical expenses $5,000\nLiability conditions\nWe defend you.',
    'Cyber incident exclusion (NM 21 09)\nWe do not pay for a cyber incident.',
    'Change endorsement (NM 30 02)\nNamed insured: Grill\nWater backup is now $25,000.',
    'Forms and endorsements\nNM 21 09 Cyber exclusion\nNM 10 31 Spoilage',
  ];
  const under = (words: string) => {
    const page = policy.findIndex((text) => text.includes(words));
    const start = policy[page]?.indexOf(words) ?? 0;
    return surroundingsOf(policy, { page: page + 1, start, end: start + words.length }).heading;
  };
  expect(under('$1,000,000')).toBe('Section II. Liability');
  expect(under('$5,000')).toBe('Section II. Liability'); // a part can go on at the next page
  expect(under('We defend')).toBe('Liability conditions');
  expect(under('We do not pay')).toBe('Cyber incident exclusion (NM 21 09)');
  expect(under('$25,000')).toBe('Change endorsement (NM 30 02)');
  expect(under('NM 10 31')).toBeNull(); // what follows a list of forms has no title of its own
});

it('goes on at the next page, past what may be a page number and a running title', () => {
  expect(around('Water backup $25,000').after).toEqual([
    'Page 1 of 2',
    'Juniper Street Bakery',
    'Spoilage has been removed at your request.',
  ]);
  expect(around('has been removed').before).toEqual([
    'Water backup $25,000',
    'Page 1 of 2',
    'Juniper Street Bakery',
  ]);
});

it('keeps a source of several lines together, and stops at the ends of the policy', () => {
  expect(around('$50,000\nWater').lines).toEqual(['Spoilage $50,000', 'Water backup $25,000']);
  expect(around('Section I. ')).toMatchObject({ heading: null, before: [] });
  expect(around('Section II').after).toEqual([]);
});
