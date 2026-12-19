import { describe, expect, it } from 'vitest';
import { merge, register, shared, type Carrier } from './index.js';
import { carrierWith } from './test-carrier.js';

const { rating, cover } = carrierWith({});
const yes = { question: 'deep_frying', is: true };

describe('register', () => {
  it('accepts definitions that fit, and returns them', () => {
    const carriers = [
      carrierWith({ id: 'a', questions: [{ ask: shared.keeps_perishables }] }),
      carrierWith({
        id: 'b',
        questions: [
          { ask: shared.keeps_perishables },
          { ask: shared.perishable_stock_value, when: { question: 'keeps_perishables', is: true } },
        ],
      }),
    ];
    expect(register(carriers)).toBe(carriers);
  });

  it.each<[string, Partial<Carrier>, string]>([
    ['a carrier id used twice', { id: 'first' }, 'the id "first" is already used'],
    [
      'two different questions with one id',
      { questions: [{ ask: { ...shared.employees, text: 'Something else?' } }] },
      'another carrier defines "employees" differently',
    ],
    [
      'a question listed twice',
      { questions: [{ ask: shared.takes_cards }, { ask: shared.takes_cards }] },
      '"takes_cards" is asked twice',
    ],
    [
      'circular conditions',
      {
        questions: [
          { ask: shared.fire_suppression, when: yes },
          { ask: shared.deep_frying, when: { question: 'fire_suppression', is: true } },
        ],
      },
      'a condition on "deep_frying"',
    ],
    [
      'a decline on a question it does not ask',
      { declines: [{ when: yes, reason: 'No.' }] },
      'a condition on "deep_frying"',
    ],
    [
      'an adjustment for an answer nobody can give',
      {
        questions: [{ ask: shared.business_type }],
        rating: {
          ...rating,
          adjustments: [
            { label: 'Casino', when: { question: 'business_type', is: 'casino' }, percent: 1 },
          ],
        },
      },
      'a condition on "business_type"',
    ],
    [
      'a number compared with a yes or no question',
      {
        questions: [{ ask: shared.takes_cards }],
        declines: [{ when: { question: 'takes_cards', atLeast: 1 }, reason: 'No.' }],
      },
      'a condition on "takes_cards"',
    ],
    [
      'a rate on something that is not money',
      {
        questions: [{ ask: shared.employees }],
        rating: { ...rating, perThousand: [{ label: 'Staff', question: 'employees', cents: 1 }] },
      },
      '"employees" is not a money question',
    ],
    [
      'cover from a question it does not ask',
      { cover: { ...cover, contents: { status: 'from_answer', question: 'contents_value' } } },
      '"contents_value" is not a money question',
    ],
    [
      'a simple answer worked out from something that is not a number',
      {
        questions: [
          { ask: shared.takes_cards },
          {
            ask: {
              id: 'modern',
              text: 'Modern?',
              type: 'yes_no',
              derivedFrom: { question: 'takes_cards', bands: [{ from: 0, answer: true }] },
            },
          },
        ],
      },
      '"modern" needs a number from "takes_cards"',
    ],
  ])('refuses %s', (_, changes, message) => {
    const first = carrierWith({ id: 'first', questions: [{ ask: shared.employees }] });
    expect(() => register([first, carrierWith(changes)])).toThrow(message);
  });
});

it('accepts carriers whose conditions point at each other, and merge settles them', () => {
  const follow = (id: string, first: Carrier['questions'][number]['ask'], then: typeof first) =>
    carrierWith({
      id,
      questions: [{ ask: first }, { ask: then, when: { question: first.id, is: true } }],
    });
  const pair = register([
    follow('a', shared.deep_frying, shared.takes_cards),
    follow('b', shared.takes_cards, shared.deep_frying),
  ]);
  const form = merge(pair, { deep_frying: false, takes_cards: true });
  expect(form.answers).toEqual({ deep_frying: false, takes_cards: true });
  expect(form.questions.find(({ question }) => question.id === 'takes_cards')?.neededBy).toEqual([
    'b',
  ]);
});
