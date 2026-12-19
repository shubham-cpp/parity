import type { Carrier } from '../carrier.js';
import { shared } from '../shared-questions.js';

/** The low-price carrier: a short form and thin extras, some of which can be bought back. */
export const northgale: Carrier = {
  id: 'northgale',
  name: 'Northgale',
  questions: [
    { ask: shared.business_type },
    { ask: shared.years_trading },
    { ask: shared.annual_sales },
    { ask: shared.contents_value },
    { ask: shared.claims_last_3_years },
    { ask: shared.rents_premises },
    { ask: shared.takes_cards },
    { ask: shared.sells_alcohol },
    { ask: shared.keeps_perishables },
    { ask: shared.staff_drive },
  ],
  declines: [
    {
      when: { question: 'years_trading', below: 1 },
      reason: 'Northgale does not insure businesses in their first year.',
    },
    {
      when: { question: 'claims_last_3_years', atLeast: 3 },
      reason: 'Northgale does not quote after three or more claims in three years.',
    },
    {
      when: { question: 'sells_alcohol', is: true },
      reason: 'Northgale does not insure businesses that sell or serve alcohol.',
    },
  ],
  cover: {
    each_occurrence: { status: 'stated', value: 1_000_000_00 },
    general_aggregate: { status: 'stated', value: 2_000_000_00 },
    products_aggregate: { status: 'stated', value: 2_000_000_00 },
    damage_to_rented_premises: { status: 'stated', value: 100_000_00 },
    medical_expenses: { status: 'stated', value: 10_000_00 },
    hired_non_owned_auto: { status: 'stated', value: 1_000_000_00 },
    contents: { status: 'from_answer', question: 'contents_value' },
    valuation: { status: 'stated', value: 'replacement_cost' },
    property_deductible: { status: 'stated', value: 2_500_00 },
    off_premises_property: { status: 'stated', value: 10_000_00 },
    business_income: { status: 'stated', value: 12 },
    business_income_waiting_period: { status: 'stated', value: '72_hours' },
    spoilage: { status: 'stated', value: 10_000_00 },
    spoilage_deductible: { status: 'stated', value: 500_00 },
    equipment_breakdown: { status: 'stated', value: true },
    water_backup: { status: 'not_included' },
    employee_dishonesty: { status: 'stated', value: 25_000_00 },
    cyber: { status: 'stated', value: 25_000_00 },
  },
  endorsements: [
    {
      id: 'spoilage_25k',
      label: 'Spoilage increased to $25,000',
      sets: { spoilage: { status: 'stated', value: 25_000_00 } },
      priceCents: 80_00,
    },
    {
      id: 'spoilage_50k',
      label: 'Spoilage increased to $50,000',
      sets: { spoilage: { status: 'stated', value: 50_000_00 } },
      priceCents: 185_00,
    },
    {
      id: 'property_deductible_1k',
      label: 'Property deductible lowered to $1,000',
      sets: { property_deductible: { status: 'stated', value: 1_000_00 } },
      priceCents: 140_00,
    },
  ],
  rating: {
    baseCents: 650_00,
    perThousand: [
      { label: 'Annual sales', question: 'annual_sales', cents: 1_40 },
      { label: 'Contents', question: 'contents_value', cents: 5_20 },
    ],
    adjustments: [
      {
        label: 'Staff driving for work',
        when: { question: 'staff_drive', is: true },
        percent: 10,
      },
      {
        label: 'No claims in 3 years',
        when: { question: 'claims_last_3_years', below: 1 },
        percent: -5,
      },
    ],
    minimumCents: 750_00,
  },
};
