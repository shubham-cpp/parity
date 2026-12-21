import { describe, expect, it } from 'vitest';

import { juniperStreetBakery, merge, quote, shared } from './index.js';
import type { Answers, Carrier } from './index.js';
import { carrierCalled, carrierWith, carriers, quoteAll } from './test-carrier.js';

const { answers } = juniperStreetBakery;

/** The same facts, with the simple questions answered too, so that a carrier can quote alone. */
const everyAnswer: Answers = {
  ...answers,
  sales_band: '500k_to_1m',
  keeps_perishables: true,
  staff_drive: true,
};

const together = (others: Carrier[], carrier: Carrier, given: Answers) =>
  quote(carrier, merge([...others, carrier], given));

describe('a carrier decides from its own questions only', () => {
  // It only asks about driving when property leaves the premises, and declines if staff drive.
  const driving = carrierWith({
    questions: [
      { ask: shared.takes_property_off_site },
      {
        ask: shared.staff_drive,
        when: { question: 'takes_property_off_site', is: true },
        because: 'Because',
      },
    ],
    declines: [{ when: { question: 'staff_drive', is: true }, reason: 'No drivers.' }],
  });

  it.each([
    [false, 'quoted'],
    [true, 'declined'],
  ])('a decline on staff driving, property off site %s: %s', (takes_property_off_site, status) => {
    const given = { ...everyAnswer, takes_property_off_site };
    expect(together([...carriers], driving, given).status).toBe(status);
  });

  // It asks about the contract always. Ferrowick and Brindlemoor ask only when stock is refrigerated.
  const contract = carrierWith({ questions: [{ ask: shared.refrigeration_contract }] });
  const noStock = { ...everyAnswer, perishable_stock_value: 0, keeps_perishables: false };

  it.each([
    ['no contract does not make Ferrowick decline', 'ferrowick', false],
    ['a contract does not give a discount at Brindlemoor', 'brindlemoor', true],
  ])('without refrigerated stock, %s', (_, id, refrigeration_contract) => {
    const given = { ...noStock, refrigeration_contract };
    const alone = quote(carrierCalled(id), merge([carrierCalled(id)], given));
    expect(alone.status).toBe('quoted');
    expect(together([...carriers, contract], carrierCalled(id), given)).toEqual(alone);
  });

  it('quoting alone equals quoting in any group, for many businesses', () => {
    const group = [contract, driving, ...carriers];
    let quotes = 0;
    for (let step = 0; step < 128; step++) {
      const bit = (place: number) => ((step >> place) & 1) === 1;
      const given: Answers = {
        ...everyAnswer,
        perishable_stock_value: bit(0) ? 35_000_00 : 0,
        keeps_perishables: bit(0),
        refrigeration_contract: bit(1),
        staff_trips_per_week: bit(2) ? 20 : 0,
        staff_drive: bit(2),
        driver_checks: bit(3),
        takes_property_off_site: bit(4),
        deep_frying: bit(5),
        fire_suppression: bit(6),
      };
      const form = merge(group, given);
      for (const [index, result] of quoteAll(group, form).entries()) {
        const carrier = group[index];
        if (!carrier) throw new Error('Expected one result for each carrier');
        expect(result).toEqual(quote(carrier, merge([carrier], given)));
        if (result.status === 'quoted') quotes++;
      }
    }
    expect(quotes).toBeGreaterThan(300);
  });
});

it('gives the same quotes whatever order the carriers are in', () => {
  const byId = (group: readonly Carrier[]) =>
    Object.fromEntries(
      quoteAll(group, merge(group, answers)).map((result) => [result.carrierId, result]),
    );
  const a = carrierCalled('northgale');
  const b = carrierCalled('brindlemoor');
  const c = carrierCalled('ferrowick');
  for (const order of [
    [a, c, b],
    [b, a, c],
    [b, c, a],
    [c, a, b],
    [c, b, a],
  ]) {
    expect(byId(order)).toEqual(byId(carriers));
  }
});

it('names the question on the form when an answer is missing', () => {
  const { perishable_stock_value: _, ...rest } = answers;
  const [northgale] = quoteAll(carriers, merge(carriers, rest));
  expect(northgale).toEqual({
    status: 'incomplete',
    carrierId: 'northgale',
    missing: ['perishable_stock_value'],
  });
});

describe('a detailed question replaces the simple one', () => {
  const ids = (group: readonly Carrier[], given: Answers) =>
    merge(group, given)
      .questions.map(({ question }) => question.id)
      .filter((id) => id !== 'rents_premises');
  const both = (group: Carrier[]) => [group, group.toReversed()];

  const anyStock = { question: 'keeps_perishables', is: true };
  const asksAfterYes = carrierWith({
    id: 'asks_after_yes',
    questions: [
      { ask: shared.keeps_perishables },
      { ask: shared.perishable_stock_value, when: anyStock, because: 'Because' },
    ],
  });

  it('when one carrier needs it anyway, even if another asks it only after a yes', () => {
    for (const group of both([...carriers, asksAfterYes])) {
      const form = merge(group, answers);
      expect(ids(group, answers)).not.toContain('keeps_perishables');
      expect(quoteAll(group, form).map(({ status }) => status)).toEqual(group.map(() => 'quoted'));
      // An old "no" cannot contradict $35,000 of stock.
      const contradicted = merge(group, { ...answers, keeps_perishables: false });
      expect(contradicted.answers.keeps_perishables).toBe(true);
    }
  });

  const asksSimple = carrierWith({
    id: 'asks_simple',
    questions: [{ ask: shared.keeps_perishables }, { ask: shared.staff_drive }],
  });
  const stockIfDriving = carrierWith({
    id: 'stock_if_driving',
    questions: [
      { ask: shared.staff_drive },
      {
        ask: shared.perishable_stock_value,
        when: { question: 'staff_drive', is: true },
        because: 'Because',
      },
    ],
  });
  const tripsIfStock = carrierWith({
    id: 'trips_if_stock',
    questions: [
      { ask: shared.keeps_perishables },
      { ask: shared.staff_trips_per_week, when: anyStock, because: 'Because' },
    ],
  });

  it.each([
    [false, ['keeps_perishables', 'staff_drive']],
    [true, ['perishable_stock_value', 'staff_drive']],
  ])('only while some carrier needs it: staff drive %s', (staff_drive, expected) => {
    for (const group of both([asksSimple, stockIfDriving])) {
      expect(ids(group, { staff_drive }).toSorted()).toEqual(expected);
    }
  });

  it.each([
    [0, ['keeps_perishables', 'staff_trips_per_week']],
    [5, ['perishable_stock_value', 'staff_trips_per_week']],
  ])('when the need follows from another detailed answer: %i trips', (trips, expected) => {
    const always = carrierWith({ id: 'trips', questions: [{ ask: shared.staff_trips_per_week }] });
    for (const group of both([asksSimple, stockIfDriving, always])) {
      // The old simple answer says the opposite and must not count.
      const given = { staff_trips_per_week: trips, staff_drive: trips === 0 };
      expect(ids(group, given).toSorted()).toEqual(expected);
    }
  });

  it('when the need follows from a simple question that stays', () => {
    for (const group of both([asksSimple, asksAfterYes, tripsIfStock])) {
      expect(ids(group, { keeps_perishables: true }).toSorted()).toEqual([
        'keeps_perishables',
        'perishable_stock_value',
        'staff_trips_per_week',
      ]);
    }
  });

  it('when two replacements wait for each other but a third carrier settles one', () => {
    const always = carrierWith({
      id: 'stock',
      questions: [{ ask: shared.perishable_stock_value }],
    });
    for (const group of both([stockIfDriving, tripsIfStock, always])) {
      expect(ids(group, { perishable_stock_value: 5_000_00 }).toSorted()).toEqual([
        'perishable_stock_value',
        'staff_trips_per_week',
      ]);
    }
  });

  it('not when two replacements wait for each other, and it still finishes', () => {
    for (const group of both([stockIfDriving, tripsIfStock])) {
      expect(ids(group, {}).toSorted()).toEqual(['keeps_perishables', 'staff_drive']);
      expect(ids(group, { staff_drive: true, keeps_perishables: true }).toSorted()).toEqual([
        'keeps_perishables',
        'perishable_stock_value',
        'staff_drive',
        'staff_trips_per_week',
      ]);
    }
  });
});

describe('the detailed question is asked only after a yes to the simple one', () => {
  const simple = carrierWith({ id: 'simple', questions: [{ ask: shared.keeps_perishables }] });
  const followUp = carrierWith({
    id: 'follow_up',
    questions: [
      { ask: shared.keeps_perishables },
      {
        ask: shared.perishable_stock_value,
        when: { question: 'keeps_perishables', is: true },
        because: 'Because',
      },
    ],
  });

  it.each([
    ['not answered', undefined, ['keeps_perishables']],
    ['no', false, ['keeps_perishables']],
    ['yes', true, ['keeps_perishables', 'perishable_stock_value']],
  ])('%s', (_, keeps_perishables, expected) => {
    for (const group of [
      [simple, followUp],
      [followUp, simple],
    ]) {
      const form = merge(group, { keeps_perishables, perishable_stock_value: 5_000_00 });
      const ids = form.questions.map(({ question }) => question.id);
      expect(ids.filter((id) => id !== 'rents_premises')).toEqual(expected);
      expect(form.answers.keeps_perishables).toBe(keeps_perishables);
    }
  });
});

describe('only businesses that rent their premises are quoted', () => {
  const group = [...carriers, carrierWith({ name: 'A future carrier' })];

  it('declines an owner everywhere and says why', () => {
    for (const result of quoteAll(group, merge(group, { ...answers, rents_premises: false }))) {
      expect(result).toMatchObject({
        status: 'declined',
        reasons: [
          'Parity only compares insurance for businesses that rent all their premises, because it does not check building coverage.',
        ],
      });
    }
  });

  it('quotes nobody until the question is answered, and asks it whoever the carrier is', () => {
    const { rents_premises: _, ...rest } = answers;
    for (const carrier of group) {
      expect(
        quote(carrier, merge([carrier], { ...everyAnswer, rents_premises: undefined })),
      ).toEqual({ status: 'incomplete', carrierId: carrier.id, missing: ['rents_premises'] });
    }
    expect(quoteAll(group, merge(group, rest)).every(({ status }) => status === 'incomplete')).toBe(
      true,
    );
  });
});
