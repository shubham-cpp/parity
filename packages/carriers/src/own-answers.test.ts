import { describe, expect, it } from 'vitest';
import {
  carriers,
  juniperStreetBakery,
  merge,
  quote,
  quoteAll,
  shared,
  type Answers,
  type Carrier,
} from './index.js';
import { carrierWith, carrierCalled } from './test-carrier.js';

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
      { ask: shared.staff_drive, when: { question: 'takes_property_off_site', is: true } },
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

describe('the detailed question depends on the simple one', () => {
  const simple = carrierWith({ id: 'simple', questions: [{ ask: shared.keeps_perishables }] });
  const followUp = carrierWith({
    id: 'follow_up',
    questions: [
      { ask: shared.keeps_perishables },
      { ask: shared.perishable_stock_value, when: { question: 'keeps_perishables', is: true } },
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
          'Parity only compares insurance for businesses that rent all their premises, because it does not check cover for buildings.',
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
