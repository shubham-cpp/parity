import { policySchema } from '@parity/contracts';
import { compare } from '@parity/coverage';
import { describe, expect, it } from 'vitest';

import {
  businessFrom,
  coverFor,
  carriers as registered,
  juniperStreetBakery,
  merge,
  quote,
  restoreOptions,
  shared,
} from './index.js';
import type { Answers, Carrier, Quote } from './index.js';
import { carrierCalled, carrierWith, carriers, quoteAll, quoted } from './test-carrier.js';

const { answers, currentPolicy, currentPremiumCents } = juniperStreetBakery;

const quoteFor = (carrier: Carrier, given: Answers, endorsements: string[] = []) =>
  quoted(quote(carrier, merge([carrier], { rents_premises: true, ...given }), { endorsements }));

describe('Juniper Street Bakery', () => {
  const form = merge(carriers, answers);
  const quotes = quoteAll(carriers, form).map(quoted);
  const differences = (offered: Quote) =>
    compare(currentPolicy, offered.cover, businessFrom(form.answers))
      .filter(({ result }) => result !== 'same')
      .map(({ result, materiality, itemId }) => `${result} ${materiality} ${itemId}`);

  it.each([
    [
      'northgale',
      2_576_00,
      900_00,
      [
        'reduced high spoilage',
        'lost medium water_backup',
        'reduced medium property_deductible',
        'gained high cyber',
        'improved low medical_expenses',
      ],
    ],
    ['brindlemoor', 3_714_00, -238_00, ['improved medium business_income_waiting_period']],
    [
      'ferrowick',
      3_083_00,
      393_00,
      [
        'unclear high hired_non_owned_auto',
        'improved high damage_to_rented_premises',
        'improved low off_premises_property',
      ],
    ],
  ])('%s', (carrierId, premiumCents, savingCents, expected) => {
    const result = quoted(quotes.find((each) => each.carrierId === carrierId));
    expect(result.premiumCents).toBe(premiumCents);
    expect(currentPremiumCents - result.premiumCents).toBe(savingCents);
    expect(differences(result)).toEqual(expected);
  });

  it('gets its cheapest quote, $900 less, by cutting spoilage from $50,000 to $10,000', () => {
    const cheapest = quoted(quotes.toSorted((a, b) => a.premiumCents - b.premiumCents)[0]);
    expect(currentPremiumCents - cheapest.premiumCents).toBe(900_00);
    expect(currentPolicy.spoilage).toEqual({ status: 'stated', value: 50_000_00 });
    expect(cheapest.cover.spoilage).toEqual({ status: 'stated', value: 10_000_00 });
  });

  it('shows how the cheapest premium was reached', () => {
    expect(quotes[0]?.breakdown).toEqual([
      { label: 'Base premium', amountCents: 650_00 },
      { label: 'Annual sales', amountCents: 868_00 },
      { label: 'Business personal property', amountCents: 936_00 },
      { label: 'Employees driving for work', amountCents: 245_00 },
      { label: 'No claims in 3 years', amountCents: -123_00 },
    ]);
  });

  describe('restoring coverage at Northgale', () => {
    const northgale = carrierCalled('northgale');
    const base = quoted(quotes[0]);

    it('offers two spoilage endorsements and says which one matches', () => {
      const result = restoreOptions(northgale, form, base, currentPolicy, 'spoilage');
      expect(result).toMatchObject({
        offered: true,
        options: [
          { endorsementId: 'spoilage_25k', matchesCurrent: false, changeCents: 80_00 },
          {
            endorsementId: 'spoilage_50k',
            matchesCurrent: true,
            changeCents: 185_00,
            quote: { premiumCents: 2_761_00, endorsements: ['spoilage_50k'] },
          },
        ],
      });
    });

    it('clears the finding once the endorsement is added', () => {
      const restored = quoted(quote(northgale, form, { endorsements: ['spoilage_50k'] }));
      expect(restored.breakdown.at(-1)).toEqual({
        label: 'Spoilage increased to $50,000',
        amountCents: 185_00,
      });
      expect(differences(restored)[0]).toBe('lost medium water_backup');
    });

    it('replaces a smaller endorsement and keeps unrelated ones', () => {
      const some = quoted(
        quote(northgale, form, { endorsements: ['spoilage_25k', 'property_deductible_1k'] }),
      );
      const result = restoreOptions(northgale, form, some, currentPolicy, 'spoilage');
      expect(result).toMatchObject({
        offered: true,
        options: [
          {
            endorsementId: 'spoilage_50k',
            changeCents: 105_00,
            quote: { endorsements: ['spoilage_50k', 'property_deductible_1k'] },
          },
        ],
      });
    });

    it('says clearly when there is nothing to offer', () => {
      expect(restoreOptions(northgale, form, base, currentPolicy, 'water_backup')).toEqual({
        offered: false,
        reason: 'Northgale does not offer an endorsement for this.',
      });
      const highest = quoted(quote(northgale, form, { endorsements: ['spoilage_50k'] }));
      expect(restoreOptions(northgale, form, highest, currentPolicy, 'spoilage')).toEqual({
        offered: false,
        reason: 'Northgale does not offer an endorsement for this beyond what is already added.',
      });
      // Only an endorsement for the same item counts as already added.
      expect(restoreOptions(northgale, form, highest, currentPolicy, 'water_backup')).toEqual({
        offered: false,
        reason: 'Northgale does not offer an endorsement for this.',
      });
    });
  });
});

describe('declines', () => {
  const year = 'Northgale does not insure businesses in their first year.';
  const claims = 'Northgale does not quote after three or more claims in three years.';
  const alcohol = 'Northgale does not insure businesses that sell or serve alcohol.';

  it.each<[string, string, Answers, string[]]>([
    ['a first year', 'northgale', { years_trading: 0 }, [year]],
    ['three claims', 'northgale', { claims_last_3_years: 3 }, [claims]],
    ['alcohol', 'northgale', { sells_alcohol: true }, [alcohol]],
    [
      'several reasons at once',
      'northgale',
      { years_trading: 0, claims_last_3_years: 5, sells_alcohol: true },
      [year, claims, alcohol],
    ],
    [
      'an office',
      'brindlemoor',
      { business_type: 'office' },
      ['Brindlemoor only insures food businesses and retail stores.'],
    ],
    [
      'fryers without suppression',
      'brindlemoor',
      { deep_frying: true, fire_suppression: false },
      ['Brindlemoor requires automatic fire suppression where food is deep-fried.'],
    ],
    [
      'sales of $2 million',
      'ferrowick',
      { annual_sales: 2_000_000_00 },
      ['Ferrowick insures businesses with sales under $2 million.'],
    ],
    [
      'no refrigeration contract',
      'ferrowick',
      { refrigeration_contract: false },
      ['Ferrowick requires a maintenance contract for refrigeration equipment.'],
    ],
  ])('%s: only %s declines', (_, declining, changes, reasons) => {
    for (const result of quoteAll(carriers, merge(carriers, { ...answers, ...changes }))) {
      if (result.carrierId === declining) {
        expect(result).toEqual({ status: 'declined', carrierId: declining, reasons });
      } else {
        expect(result.status).toBe('quoted');
      }
    }
  });

  it('leaves the other quotes exactly as they were', () => {
    const before = quoteAll(carriers, merge(carriers, answers));
    const after = quoteAll(carriers, merge(carriers, { ...answers, sells_alcohol: true }));
    expect(after[0]?.status).toBe('declined');
    expect(after.slice(1)).toEqual(before.slice(1));
  });

  it('just below each limit is accepted', () => {
    const edge = {
      ...answers,
      years_trading: 1,
      claims_last_3_years: 2,
      annual_sales: 1_999_999_99,
    };
    for (const result of quoteAll(carriers, merge(carriers, edge))) {
      expect(result.status).toBe('quoted');
    }
  });
});

describe('missing answers', () => {
  it('names them instead of guessing, and lets the other carriers quote', () => {
    const { property_below_ground: _, ...rest } = answers;
    const [northgale, brindlemoor, ferrowick] = quoteAll(carriers, merge(carriers, rest));
    expect(northgale?.status).toBe('quoted');
    expect(brindlemoor?.status).toBe('quoted');
    expect(ferrowick).toEqual({
      status: 'incomplete',
      carrierId: 'ferrowick',
      missing: ['property_below_ground'],
    });
  });
});

describe('pricing', () => {
  const pays = (cents: number) =>
    carrierWith({
      questions: [{ ask: shared.annual_sales }],
      rating: {
        baseCents: 0,
        perThousand: [{ label: 'Sales', question: 'annual_sales', cents }],
        adjustments: [],
        minimumCents: 0,
      },
    });

  it.each([
    [1_499_99, 1_00], // $1.49999
    [1_500_00, 2_00], // $1.50 exactly
    [2_499_99, 2_00],
    [2_500_00, 3_00],
    [0, 0],
  ])('rounds %i cents of sales at $1 per $1,000 to %i cents', (annual_sales, expected) => {
    expect(quoteFor(pays(1_00), { annual_sales }).premiumCents).toBe(expected);
  });

  it('rounds a discount the same way and adds percentages without compounding', () => {
    const carrier = carrierWith({
      questions: [{ ask: shared.takes_cards }],
      rating: {
        baseCents: 150_00,
        perThousand: [],
        adjustments: [
          { label: 'Up', when: { question: 'takes_cards', is: true }, percent: 10 },
          { label: 'Down', when: { question: 'takes_cards', is: true }, percent: -5 },
          { label: 'Not met', when: { question: 'takes_cards', is: false }, percent: 50 },
        ],
        minimumCents: 0,
      },
    });
    expect(quoteFor(carrier, { takes_cards: true }).breakdown).toEqual([
      { label: 'Base premium', amountCents: 150_00 },
      { label: 'Up', amountCents: 15_00 },
      { label: 'Down', amountCents: -7_00 }, // -7.50, halves up
    ]);
  });

  it('makes up the minimum premium after adjustments and before endorsements', () => {
    const carrier = carrierWith({
      questions: [{ ask: shared.takes_cards }],
      rating: {
        baseCents: 100_00,
        perThousand: [],
        adjustments: [{ label: 'Up', when: { question: 'takes_cards', is: true }, percent: 10 }],
        minimumCents: 250_00,
      },
      endorsements: [
        {
          id: 'cyber',
          label: 'Cyber',
          sets: { cyber: { status: 'stated', value: 50_000_00 } },
          priceCents: 40_00,
        },
      ],
    });
    expect(quoteFor(carrier, { takes_cards: true }, ['cyber']).breakdown).toEqual([
      { label: 'Base premium', amountCents: 100_00 },
      { label: 'Up', amountCents: 10_00 },
      { label: 'Minimum premium', amountCents: 140_00 },
      { label: 'Cyber', amountCents: 40_00 },
    ]);
  });

  it('is repeatable, in whole cents, and equal to its breakdown for many businesses', () => {
    for (let step = 0; step < 300; step++) {
      const form = merge(carriers, {
        ...answers,
        annual_sales: step * 6_543_21,
        contents_value: step * 1_234_57,
        staff_trips_per_week: step % 30,
        claims_last_3_years: step % 3,
      });
      const results = quoteAll(carriers, form);
      expect(quoteAll(carriers, form)).toEqual(results);
      for (const { premiumCents, breakdown } of results.map(quoted)) {
        expect(Number.isSafeInteger(premiumCents) && premiumCents > 0).toBe(true);
        expect(breakdown.reduce((sum, line) => sum + line.amountCents, 0)).toBe(premiumCents);
      }
    }
  });

  it('charges each shipped carrier its own minimum and surcharges', () => {
    // $650 less 5% is under the minimum.
    const small = { ...answers, annual_sales: 0, contents_value: 0, staff_drive: false };
    const northgale = quoteFor(carrierCalled('northgale'), { ...small, keeps_perishables: false });
    expect(northgale.premiumCents).toBe(750_00);
    // $900 and $1,350 for contents, then 60% for sales and 12% for staff driving.
    const ferrowick = quoteFor(carrierCalled('ferrowick'), {
      ...answers,
      sales_band: '1m_to_2m',
      keeps_perishables: true,
      staff_drive: true,
    });
    expect(ferrowick.premiumCents).toBe(3_870_00);
  });

  it('treats a contents value of nothing as no contents coverage', () => {
    const result = quoteFor(carrierCalled('northgale'), {
      ...answers,
      contents_value: 0,
      keeps_perishables: true,
      staff_drive: true,
    });
    expect(result.cover.contents).toEqual({ status: 'not_included' });
  });
});

describe('endorsements', () => {
  const form = merge(carriers, answers);
  it.each([
    ['unknown', ['nope'], 'cannot add these endorsements: nope'],
    ['repeated', ['spoilage_25k', 'spoilage_25k'], 'cannot add these endorsements'],
    ['conflicting', ['spoilage_25k', 'spoilage_50k'], 'change the same coverage'],
  ])('refuses an %s choice', (_, ids, message) => {
    expect(() => quote(carrierCalled('northgale'), form, { endorsements: ids })).toThrow(message);
  });
});

// The live list, so that a new carrier is checked as soon as it is registered.
describe.each(registered.map((carrier) => [carrier.name, carrier] as const))(
  'the definition of %s',
  (_, carrier) => {
    const everyAnswer = Object.fromEntries(
      carrier.questions.map(({ ask }) => [ask.id, 100_000_00]),
    );
    const base = coverFor(carrier, everyAnswer, []);

    it('states coverage that is a valid policy', () => {
      for (const endorsements of [[], ...carrier.endorsements.map((each) => [each])]) {
        const cover = coverFor(carrier, everyAnswer, endorsements);
        expect(policySchema.parse(cover)).toEqual(cover);
      }
    });

    it('never makes coverage worse with an endorsement', () => {
      for (const endorsement of carrier.endorsements) {
        const better = coverFor(carrier, everyAnswer, [endorsement]);
        const results = compare(base, better, {}).map(({ result }) => result);
        expect(results).not.toContain('lost');
        expect(results).not.toContain('reduced');
        expect(results.some((result) => result === 'improved' || result === 'gained')).toBe(true);
      }
    });
  },
);
