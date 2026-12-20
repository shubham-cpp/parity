import type { Carrier } from '../carrier.js';
import { shared } from '../shared-questions.js';

/** The middle option: good coverage and simple bands, but its quote leaves one limit out. */
export const ferrowick: Carrier = {
  id: 'ferrowick',
  name: 'Ferrowick',
  questions: [
    { ask: shared.business_type },
    { ask: shared.years_trading },
    { ask: shared.sales_band },
    { ask: shared.contents_value },
    { ask: shared.employees },
    { ask: shared.keeps_perishables },
    {
      ask: shared.refrigeration_contract,
      when: { question: 'keeps_perishables', is: true },
      because: 'Because there is refrigerated inventory',
    },
    { ask: shared.staff_drive },
    { ask: shared.property_below_ground },
    { ask: shared.takes_property_off_site },
  ],
  declines: [
    {
      when: { question: 'sales_band', is: '2m_or_more' },
      reason: 'Ferrowick insures businesses with sales under $2 million.',
    },
    {
      when: { question: 'refrigeration_contract', is: false },
      reason: 'Ferrowick requires a maintenance contract for refrigeration equipment.',
    },
  ],
  cover: {
    each_occurrence: { status: 'stated', value: 1_000_000_00 },
    general_aggregate: { status: 'stated', value: 2_000_000_00 },
    products_aggregate: { status: 'stated', value: 2_000_000_00 },
    damage_to_rented_premises: { status: 'stated', value: 300_000_00 },
    medical_expenses: { status: 'stated', value: 5_000_00 },
    // The quote lists this coverage without saying how much it pays.
    hired_non_owned_auto: { status: 'unknown' },
    contents: { status: 'from_answer', question: 'contents_value' },
    valuation: { status: 'stated', value: 'replacement_cost' },
    property_deductible: { status: 'stated', value: 1_000_00 },
    off_premises_property: { status: 'stated', value: 25_000_00 },
    business_income: { status: 'stated', value: 12 },
    business_income_waiting_period: { status: 'stated', value: 72 },
    spoilage: { status: 'stated', value: 50_000_00 },
    spoilage_deductible: { status: 'stated', value: 500_00 },
    equipment_breakdown: { status: 'stated', value: true },
    water_backup: { status: 'stated', value: 25_000_00 },
    employee_dishonesty: { status: 'stated', value: 25_000_00 },
    cyber: { status: 'not_included' },
  },
  endorsements: [
    {
      id: 'water_backup_50k',
      label: 'Water backup increased to $50,000',
      sets: { water_backup: { status: 'stated', value: 50_000_00 } },
      priceCents: 95_00,
    },
  ],
  rating: {
    baseCents: 900_00,
    perThousand: [{ label: 'Business personal property', question: 'contents_value', cents: 7_50 }],
    adjustments: [
      {
        label: 'Sales of $500,000 to $1 million',
        when: { question: 'sales_band', is: '500k_to_1m' },
        percent: 25,
      },
      {
        label: 'Sales of $1 million to $2 million',
        when: { question: 'sales_band', is: '1m_to_2m' },
        percent: 60,
      },
      {
        label: 'Employees driving for work',
        when: { question: 'staff_drive', is: true },
        percent: 12,
      },
      {
        label: 'Property below ground',
        when: { question: 'property_below_ground', is: true },
        percent: 6,
      },
    ],
    minimumCents: 850_00,
  },
};
