import type { Carrier } from '../carrier.js';
import { foodBusinesses, shared } from '../shared-questions.js';

/** The specialist: asks for the most detail about food and driving, and charges for broad coverage. */
export const brindlemoor: Carrier = {
  id: 'brindlemoor',
  name: 'Brindlemoor',
  questions: [
    { ask: shared.business_type },
    { ask: shared.annual_sales },
    { ask: shared.contents_value },
    { ask: shared.claims_last_3_years },
    { ask: shared.employees },
    { ask: shared.perishable_stock_value },
    {
      ask: shared.refrigeration_contract,
      when: { question: 'perishable_stock_value', atLeast: 1 },
      because: 'Because there is refrigerated inventory',
    },
    { ask: shared.staff_trips_per_week },
    {
      ask: shared.driver_checks,
      when: { question: 'staff_trips_per_week', atLeast: 1 },
      because: 'Because employees drive for work',
    },
    { ask: shared.relies_on_equipment },
    {
      ask: shared.deep_frying,
      when: { question: 'business_type', isOneOf: foodBusinesses },
      because: 'Because the business sells food',
    },
    {
      ask: shared.fire_suppression,
      when: { question: 'deep_frying', is: true },
      because: 'Because food is deep-fried',
    },
  ],
  declines: [
    {
      when: { question: 'business_type', is: 'office' },
      reason: 'Brindlemoor only insures food businesses and retail stores.',
    },
    {
      when: { question: 'fire_suppression', is: false },
      reason: 'Brindlemoor requires automatic fire suppression where food is deep-fried.',
    },
  ],
  cover: {
    each_occurrence: { status: 'stated', value: 1_000_000_00 },
    general_aggregate: { status: 'stated', value: 2_000_000_00 },
    products_aggregate: { status: 'stated', value: 2_000_000_00 },
    damage_to_rented_premises: { status: 'stated', value: 100_000_00 },
    medical_expenses: { status: 'stated', value: 5_000_00 },
    hired_non_owned_auto: { status: 'stated', value: 1_000_000_00 },
    contents: { status: 'from_answer', question: 'contents_value' },
    valuation: { status: 'stated', value: 'replacement_cost' },
    property_deductible: { status: 'stated', value: 1_000_00 },
    off_premises_property: { status: 'stated', value: 10_000_00 },
    business_income: { status: 'stated', value: 12 },
    business_income_waiting_period: { status: 'stated', value: 24 },
    spoilage: { status: 'stated', value: 50_000_00 },
    spoilage_deductible: { status: 'stated', value: 500_00 },
    equipment_breakdown: { status: 'stated', value: true },
    water_backup: { status: 'stated', value: 25_000_00 },
    employee_dishonesty: { status: 'stated', value: 25_000_00 },
    cyber: { status: 'not_included' },
  },
  endorsements: [
    {
      id: 'cyber_50k',
      label: 'Cyber incident coverage of $50,000',
      sets: { cyber: { status: 'stated', value: 50_000_00 } },
      priceCents: 220_00,
    },
    {
      id: 'off_premises_25k',
      label: 'Off-premises property increased to $25,000',
      sets: { off_premises_property: { status: 'stated', value: 25_000_00 } },
      priceCents: 60_00,
    },
  ],
  rating: {
    baseCents: 900_00,
    perThousand: [
      { label: 'Annual sales', question: 'annual_sales', cents: 1_90 },
      { label: 'Business personal property', question: 'contents_value', cents: 6_40 },
    ],
    adjustments: [
      {
        label: 'Refrigerated inventory of $25,000 or more',
        when: { question: 'perishable_stock_value', atLeast: 25_000_00 },
        percent: 8,
      },
      {
        label: 'Refrigeration maintenance contract',
        when: { question: 'refrigeration_contract', is: true },
        percent: -3,
      },
      {
        label: '15 or more work trips a week',
        when: { question: 'staff_trips_per_week', atLeast: 15 },
        percent: 10,
      },
      {
        label: 'Driving records not checked',
        when: { question: 'driver_checks', is: false },
        percent: 5,
      },
      {
        label: 'Claims in the last 3 years',
        when: { question: 'claims_last_3_years', atLeast: 1 },
        percent: 12,
      },
    ],
    minimumCents: 1_100_00,
  },
};
