import { canBind, compare } from '@parity/coverage';
import type { Finding, Policy, Review } from '@parity/coverage';
import { describe, expect, it } from 'vitest';

import {
  businessFrom,
  juniperStreetBakery,
  merge,
  quote,
  restoreOptions,
  shared,
} from './index.js';
import type { Endorsement, SuppliedValues } from './index.js';
import { carrierCalled, carriers, carrierWith, quoted } from './test-carrier.js';

const { answers, currentPolicy } = juniperStreetBakery;
const form = merge(carriers, answers);
const [northgale, ferrowick] = [carrierCalled('northgale'), carrierCalled('ferrowick')];

const stated = <V>(value: V) => ({ status: 'stated', value }) as const;
const renter = { rents_premises: true };

describe('restoring cover', () => {
  const base = quoted(quote(northgale, form));

  it('offers nothing once the carrier would decline or is missing an answer', () => {
    const { annual_sales: _, ...rest } = answers;
    for (const changed of [{ ...answers, sells_alcohol: true }, rest]) {
      const result = restoreOptions(
        northgale,
        merge(carriers, changed),
        base,
        currentPolicy,
        'spoilage',
      );
      expect(result).toEqual({
        offered: false,
        reason: 'Northgale cannot quote with the answers as they are now.',
      });
    }
  });

  it('refuses a quote from another carrier', () => {
    expect(() => restoreOptions(ferrowick, form, base, currentPolicy, 'spoilage')).toThrow(
      'not from Ferrowick',
    );
  });

  it('measures the price change from what the quote costs with the answers as they are now', () => {
    const more = merge(carriers, { ...answers, annual_sales: 900_000_00 });
    const result = restoreOptions(northgale, more, base, currentPolicy, 'spoilage');
    expect(result).toMatchObject({ options: [{ changeCents: 80_00 }, { changeCents: 185_00 }] });
  });

  it('says to change the answer when the cover comes from an answer', () => {
    const lower = merge(carriers, { ...answers, contents_value: 100_000_00 });
    const reduced = quoted(quote(northgale, lower));
    expect(restoreOptions(northgale, lower, reduced, currentPolicy, 'contents')).toEqual({
      offered: false,
      reason:
        'This follows the answer to "What would it cost to replace all equipment, furniture and inventory?" To change the coverage, change that answer.',
      question: 'contents_value',
    });
  });

  const cyber = (id: string, value: number, priceCents: number): Endorsement => ({
    id,
    label: id,
    sets: { cyber: stated(value) },
    priceCents,
  });
  const without = (changes: Partial<Policy>) => ({ ...carrierWith({}).cover, ...changes });

  it('brings back cover that was lost, cheapest first', () => {
    const carrier = carrierWith({
      cover: without({ cyber: { status: 'not_included' } }),
      endorsements: [cyber('large', 50_000_00, 90_00), cyber('small', 25_000_00, 40_00)],
    });
    const alone = merge([carrier], renter);
    const before = { ...currentPolicy, cyber: stated(25_000_00) };
    expect(
      restoreOptions(carrier, alone, quoted(quote(carrier, alone)), before, 'cyber'),
    ).toMatchObject({
      offered: true,
      options: [
        { endorsementId: 'small', matchesCurrent: true, changeCents: 40_00 },
        { endorsementId: 'large', matchesCurrent: true, changeCents: 90_00 },
      ],
    });
  });

  it('offers an endorsement that states what the quote leaves unclear', () => {
    const carrier = carrierWith({
      cover: without({ cyber: { status: 'unknown' } }),
      endorsements: [cyber('small', 25_000_00, 40_00)],
    });
    const alone = merge([carrier], renter);
    const quoteAlone = quoted(quote(carrier, alone));
    const before = { ...currentPolicy, cyber: stated(50_000_00) };
    expect(restoreOptions(carrier, alone, quoteAlone, before, 'cyber')).toMatchObject({
      options: [{ endorsementId: 'small', matchesCurrent: false, makesWorse: [] }],
    });
  });

  it('counts cover the client never had as matching', () => {
    const carrier = carrierWith({
      cover: without({ cyber: { status: 'not_included' } }),
      endorsements: [cyber('small', 25_000_00, 40_00)],
    });
    const alone = merge([carrier], renter);
    const quoteAlone = quoted(quote(carrier, alone));
    expect(restoreOptions(carrier, alone, quoteAlone, currentPolicy, 'cyber')).toMatchObject({
      options: [{ matchesCurrent: true }],
    });
  });

  it('lists the other cover that gets worse when it replaces a bundle', () => {
    const bundle: Endorsement = {
      id: 'bundle',
      label: 'Bundle',
      sets: {
        cyber: stated(25_000_00),
        water_backup: stated(25_000_00),
        hired_non_owned_auto: stated(1_000_000_00),
      },
      priceCents: 100_00,
    };
    const carrier = carrierWith({
      cover: without({
        cyber: { status: 'not_included' },
        water_backup: { status: 'not_included' },
        hired_non_owned_auto: { status: 'unknown' },
      }),
      endorsements: [bundle, cyber('large', 50_000_00, 90_00)],
    });
    const alone = merge([carrier], renter);
    const quoteAlone = quoted(quote(carrier, alone, { endorsements: ['bundle'] }));
    expect(restoreOptions(carrier, alone, quoteAlone, currentPolicy, 'cyber')).toMatchObject({
      options: [{ endorsementId: 'large', makesWorse: ['hired_non_owned_auto', 'water_backup'] }],
    });
  });

  it('lists nothing when no other cover gets worse', () => {
    expect(restoreOptions(northgale, form, base, currentPolicy, 'spoilage')).toMatchObject({
      options: [{ makesWorse: [] }, { makesWorse: [] }],
    });
  });
});

describe('a value the agent supplies', () => {
  const auto = (value: number): SuppliedValues => ({ hired_non_owned_auto: stated(value) });

  const reviewWith = (supplied: SuppliedValues, endorsements: string[] = []) => {
    const result = quoted(quote(ferrowick, form, { supplied, endorsements }));
    const findings = compare(currentPolicy, result.cover, businessFrom(form.answers));
    return { fingerprint: 'as shown', premiumCents: result.premiumCents, findings, accepted: {} };
  };
  const sign = (review: Review, acknowledged: Finding['itemId'][] = []): Review => ({
    ...review,
    signature: { name: 'June Park', fingerprint: 'as shown', acknowledged },
  });

  it('is needed before Ferrowick can be bound', () => {
    expect(canBind(sign(reviewWith({})))).toEqual({
      allowed: false,
      blocks: [{ rule: 'value_unclear', itemId: 'hired_non_owned_auto' }],
    });
  });

  it('clears Ferrowick when it matches', () => {
    expect(canBind(sign(reviewWith(auto(1_000_000_00))))).toEqual({ allowed: true });
  });

  it('is a reduction to restore or accept when it is worse', () => {
    const review = reviewWith(auto(500_000_00));
    expect(canBind(sign(review))).toEqual({
      allowed: false,
      blocks: [{ rule: 'loss_not_resolved', itemId: 'hired_non_owned_auto' }],
    });
    const finding = review.findings.find(({ itemId }) => itemId === 'hired_non_owned_auto');
    if (!finding) throw new Error('Expected a finding');
    const accepted = { hired_non_owned_auto: { reason: 'Two short trips a week.', finding } };
    expect(canBind(sign({ ...review, accepted }, ['hired_non_owned_auto']))).toEqual({
      allowed: true,
    });
  });

  it('can be that the cover is not included, which is a loss', () => {
    const supplied: SuppliedValues = { hired_non_owned_auto: { status: 'not_included' } };
    expect(quoted(quote(ferrowick, form, { supplied })).supplied).toEqual(supplied);
    expect(canBind(sign(reviewWith(supplied)))).toEqual({
      allowed: false,
      blocks: [{ rule: 'loss_not_resolved', itemId: 'hired_non_owned_auto' }],
    });
  });

  it('never replaces what the carrier stated, and is recorded only where it was used', () => {
    const supplied: SuppliedValues = {
      ...auto(1_000_000_00),
      spoilage: stated(1_000_000_00), // stated by the carrier
      cyber: stated(50_000_00), // the carrier says it is not included
    };
    const result = quoted(quote(ferrowick, form, { supplied }));
    expect(result.cover.spoilage).toEqual(stated(50_000_00));
    expect(result.cover.cyber).toEqual({ status: 'not_included' });
    expect(result.supplied).toEqual(auto(1_000_000_00));
    expect(quoted(quote(ferrowick, form)).supplied).toEqual({});
    const nothing: SuppliedValues = { hired_non_owned_auto: { status: 'unknown' } };
    expect(quoted(quote(ferrowick, form, { supplied: nothing })).supplied).toEqual({});
  });

  it('survives adding an endorsement', () => {
    const base = quoted(quote(ferrowick, form, { supplied: auto(1_000_000_00) }));
    const more = { ...currentPolicy, water_backup: stated(50_000_00) };
    expect(restoreOptions(ferrowick, form, base, more, 'water_backup')).toMatchObject({
      options: [
        {
          makesWorse: [],
          quote: {
            cover: { hired_non_owned_auto: stated(1_000_000_00), water_backup: stated(50_000_00) },
            supplied: auto(1_000_000_00),
          },
        },
      ],
    });
  });

  it('gives way to an endorsement that states the value', () => {
    const carrier = carrierWith({
      questions: [{ ask: shared.employees }],
      cover: { ...carrierWith({}).cover, cyber: { status: 'unknown' } },
      endorsements: [
        { id: 'cyber', label: 'Cyber', sets: { cyber: stated(50_000_00) }, priceCents: 40_00 },
      ],
    });
    const result = quoted(
      quote(carrier, merge([carrier], { ...renter, employees: 1 }), {
        endorsements: ['cyber'],
        supplied: { cyber: stated(10_000_00) },
      }),
    );
    expect(result.cover.cyber).toEqual(stated(50_000_00));
    expect(result.supplied).toEqual({});
  });
});
