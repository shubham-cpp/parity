import { describe, expect, it } from 'vitest';
import {
  businessFrom,
  isAnswerTo,
  juniperStreetBakery,
  meets,
  merge,
  shared,
  type Answer,
  type Answers,
  type Carrier,
  type Condition,
  type Form,
  type Question,
} from './index.js';
import { carriers, carrierWith } from './test-carrier.js';

/** Who needs each question, without the one that every carrier asks. */
const asked = (form: Form) =>
  Object.fromEntries(
    form.questions
      .filter(({ question }) => question.id !== 'rents_premises')
      .map(({ question, neededBy }) => [question.id, neededBy]),
  );

const simple = carrierWith({ id: 'simple', questions: [{ ask: shared.staff_drive }] });
const detailed = carrierWith({ id: 'detailed', questions: [{ ask: shared.staff_trips_per_week }] });

describe('merge', () => {
  it('asks a shared question once and records who needs it', () => {
    const a = carrierWith({ id: 'a', questions: [{ ask: shared.employees }] });
    const b = carrierWith({
      id: 'b',
      questions: [{ ask: shared.employees }, { ask: shared.takes_cards }],
    });
    expect(asked(merge([a, b], {}))).toEqual({ employees: ['a', 'b'], takes_cards: ['b'] });
  });

  it('turns the three carriers into one form without duplicates', () => {
    const form = merge(carriers, juniperStreetBakery.answers);
    const ids = form.questions.map(({ question }) => question.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Northgale, Brindlemoor (no fryers, so no follow-up) and Ferrowick, with the question all ask.
    expect(form.questions.flatMap(({ neededBy }) => neededBy)).toHaveLength(10 + 12 + 11);
    expect(ids).toHaveLength(17);
    expect(asked(form)).toMatchObject({
      contents_value: ['northgale', 'brindlemoor', 'ferrowick'],
      refrigeration_contract: ['brindlemoor', 'ferrowick'],
      property_below_ground: ['ferrowick'],
    });
    expect(form.questions.every(({ question }) => form.answers[question.id] !== undefined)).toBe(
      true,
    );
  });
});

describe('merge: conditional questions', () => {
  it.each<[string, Answers, boolean]>([
    ['before the first answer', {}, false],
    ['after "no"', { deep_frying: false }, false],
    ['after "yes"', { business_type: 'cafe', deep_frying: true }, true],
  ])('fire suppression, %s', (_, answers, appears) => {
    expect('fire_suppression' in asked(merge(carriers, answers))).toBe(appears);
  });

  it.each<[string, boolean]>([
    ['bakery', true],
    ['cafe', true],
    ['shop', false],
  ])('deep frying, for "%s"', (business_type, appears) => {
    expect('deep_frying' in asked(merge(carriers, { business_type }))).toBe(appears);
  });

  it.each<[string, Answers, string[] | undefined]>([
    ['not answered', {}, undefined],
    ['no stock', { perishable_stock_value: 0 }, undefined],
    ['some stock', { perishable_stock_value: 1 }, ['brindlemoor', 'ferrowick']],
  ])('refrigeration contract, %s', (_, answers, neededBy) => {
    expect(asked(merge(carriers, answers)).refrigeration_contract).toEqual(neededBy);
  });

  it('follows a chain, and drops the rest of it when the first answer changes', () => {
    const chain = carrierWith({
      questions: [
        { ask: shared.deep_frying },
        {
          ask: shared.fire_suppression,
          when: { question: 'deep_frying', is: true },
          because: 'Because',
        },
        {
          ask: shared.refrigeration_contract,
          when: { question: 'fire_suppression', is: true },
          because: 'Because',
        },
      ],
    });
    const answers = { deep_frying: true, fire_suppression: true, refrigeration_contract: true };
    expect(merge([chain], answers).answers).toEqual(answers);
    const changed = merge([chain], { ...answers, deep_frying: false });
    expect(Object.keys(asked(changed))).toEqual(['deep_frying']);
    expect(changed.answers).toEqual({ deep_frying: false });
  });
});

describe('merge: what a follow-up follows', () => {
  const followUps = (group: readonly Carrier[], answers: Answers) =>
    Object.fromEntries(
      merge(group, answers).questions.flatMap(({ question, followUp }) =>
        followUp ? [[question.id, followUp.question]] : [],
      ),
    );

  it('names the question on the form, also when it replaced the one in the condition', () => {
    const given = { ...juniperStreetBakery.answers, deep_frying: true };
    for (const group of [carriers, carriers.toReversed()]) {
      expect(followUps(group, given)).toEqual({
        refrigeration_contract: 'perishable_stock_value',
        driver_checks: 'staff_trips_per_week',
        deep_frying: 'business_type',
        fire_suppression: 'deep_frying',
      });
    }
    const contract = merge(carriers, given).questions.find(
      ({ question }) => question.id === 'refrigeration_contract',
    );
    expect(contract?.followUp?.because).toBe('Because there is refrigerated inventory');
  });

  const when = { question: 'takes_cards', is: true };
  const follows = carrierWith({
    id: 'follows',
    questions: [
      { ask: shared.takes_cards },
      { ask: shared.employees, when, because: 'Because cards are taken' },
    ],
  });
  const always = carrierWith({ id: 'always', questions: [{ ask: shared.employees }] });

  it('is nothing when another carrier asks it anyway', () => {
    expect(followUps([follows], { takes_cards: true })).toEqual({ employees: 'takes_cards' });
    expect(followUps([follows, always], { takes_cards: true })).toEqual({});
    expect(followUps([always, follows], { takes_cards: true })).toEqual({});
  });

  it('is never the question itself', () => {
    const howMuchAfterAny = carrierWith({
      id: 'how_much',
      questions: [
        { ask: shared.staff_drive },
        {
          ask: shared.staff_trips_per_week,
          when: { question: 'staff_drive', is: true },
          because: 'Because employees drive',
        },
      ],
    });
    expect(followUps([howMuchAfterAny], { staff_drive: true })).toEqual({
      staff_trips_per_week: 'staff_drive',
    });
    expect(followUps([howMuchAfterAny, detailed], { staff_trips_per_week: 3 })).toEqual({});
  });
});

describe('merge: the same fact at two levels of detail', () => {
  it('asks the simple question when nobody needs more', () => {
    expect(asked(merge([simple], {}))).toEqual({ staff_drive: ['simple'] });
  });

  it.each([
    ['simple carrier first', [simple, detailed], ['simple', 'detailed']],
    ['detailed carrier first', [detailed, simple], ['detailed', 'simple']],
  ])('asks only the detailed one for both, %s', (_, both, neededBy) => {
    expect(asked(merge(both, {}))).toEqual({ staff_trips_per_week: neededBy });
  });

  it('lists a carrier once when it asks both versions itself', () => {
    const both = carrierWith({
      id: 'both',
      questions: [{ ask: shared.staff_drive }, { ask: shared.staff_trips_per_week }],
    });
    expect(asked(merge([both], {}))).toEqual({ staff_trips_per_week: ['both'] });
  });

  it.each([
    [0, false],
    [1, true],
    [20, true],
  ])('works out from %i trips that staff driving is %s', (trips, drives) => {
    const { answers } = merge([simple, detailed], { staff_trips_per_week: trips });
    expect(answers).toEqual({ staff_trips_per_week: trips, staff_drive: drives });
  });

  it('recognizes the same question in two copies of its definition', () => {
    // The first carrier has the detailed question but does not need it; the second does.
    const copy = structuredClone(shared.staff_trips_per_week);
    const asksLater = carrierWith({
      id: 'later',
      questions: [
        { ask: shared.takes_cards },
        { ask: copy, when: { question: 'takes_cards', is: true }, because: 'Because' },
      ],
    });
    expect(asked(merge([simple, asksLater, detailed], { takes_cards: false }))).toEqual({
      staff_trips_per_week: ['simple', 'detailed'],
      takes_cards: ['later'],
    });
  });

  it('ignores an old simple answer once the detailed question is asked', () => {
    const answers = { staff_drive: true, staff_trips_per_week: 0 };
    expect(merge([simple, detailed], answers).answers.staff_drive).toBe(false);
    expect(merge([simple, detailed], { staff_drive: true }).answers).toEqual({});
  });

  it('ignores an old detailed answer once only the simple question is asked', () => {
    const answers = { staff_drive: false, staff_trips_per_week: 20 };
    expect(merge([simple], answers).answers).toEqual({ staff_drive: false });
  });

  it.each([
    [0, 'under_500k'],
    [499_999_99, 'under_500k'],
    [500_000_00, '500k_to_1m'],
    [999_999_99, '500k_to_1m'],
    [1_000_000_00, '1m_to_2m'],
    [1_999_999_99, '1m_to_2m'],
    [2_000_000_00, '2m_or_more'],
  ])('puts sales of %i cents in the band %s', (annual_sales, band) => {
    expect(merge(carriers, { annual_sales }).answers.sales_band).toBe(band);
  });
});

describe('meets', () => {
  it.each<[Condition, Answer | undefined, boolean]>([
    [{ question: 'q', is: true }, true, true],
    [{ question: 'q', is: true }, false, false],
    [{ question: 'q', is: false }, false, true],
    [{ question: 'q', is: false }, undefined, false],
    [{ question: 'q', is: 'cafe' }, 'cafe', true],
    [{ question: 'q', is: 'cafe' }, 'shop', false],
    [{ question: 'q', atLeast: 3 }, 3, true],
    [{ question: 'q', atLeast: 3 }, 2, false],
    [{ question: 'q', atLeast: 0 }, undefined, false],
    [{ question: 'q', below: 1 }, 0, true],
    [{ question: 'q', below: 1 }, 1, false],
    [{ question: 'q', below: 1 }, undefined, false],
    [{ question: 'q', below: 1 }, false, false],
  ])('%o with the answer %s: %s', (condition, answer, expected) => {
    expect(meets(condition, answer)).toBe(expected);
  });
});

describe('isAnswerTo', () => {
  it.each<[Question, Answer | undefined, boolean]>([
    [shared.takes_cards, false, true],
    [shared.takes_cards, 'false', false],
    [shared.annual_sales, 0, true],
    [shared.annual_sales, -1, false],
    [shared.annual_sales, 10.5, false],
    [shared.annual_sales, NaN, false],
    [shared.employees, 8, true],
    [shared.employees, '8', false],
    [shared.business_type, 'bakery', true],
    [shared.business_type, 'casino', false],
    [shared.business_type, undefined, false],
  ])('$id: %s is %s', (question, answer, expected) => {
    expect(isAnswerTo(question, answer)).toBe(expected);
  });

  it('decides what merge keeps: an answer that does not fit counts as unanswered', () => {
    expect(merge([detailed], { staff_trips_per_week: 'many' }).answers).toEqual({});
  });
});

describe('businessFrom', () => {
  it('reads every fact from the bakery', () => {
    expect(businessFrom(merge(carriers, juniperStreetBakery.answers).answers)).toEqual({
      sellsFood: true,
      staffDriveForWork: true,
      keepsPerishableStock: true,
      reliesOnEquipment: true,
      takesPropertyOffSite: false,
      keepsPropertyBelowGround: false,
      hasEmployees: true,
      takesCardPayments: true,
    });
  });

  it('leaves out what was not answered', () => {
    expect(businessFrom({})).toEqual({});
    expect(businessFrom({ employees: 0 })).toEqual({ hasEmployees: false });
    expect(businessFrom({ employees: 1 })).toEqual({ hasEmployees: true });
  });

  it('does not guess whether a shop sells food', () => {
    expect(businessFrom({ business_type: 'shop' })).toEqual({});
    expect(businessFrom({ business_type: 'cafe' })).toEqual({ sellsFood: true });
  });

  it('uses a detailed answer when no carrier asks the simple question', () => {
    const { answers } = merge([detailed], { staff_trips_per_week: 3 });
    expect(businessFrom(answers)).toEqual({ staffDriveForWork: true });
  });
});
