import type { Policy } from '@parity/coverage';

import type { Answers } from './questions.js';

const currentPolicy: Policy = {
  each_occurrence: { status: 'stated', value: 1_000_000_00 },
  general_aggregate: { status: 'stated', value: 2_000_000_00 },
  products_aggregate: { status: 'stated', value: 2_000_000_00 },
  damage_to_rented_premises: { status: 'stated', value: 100_000_00 },
  medical_expenses: { status: 'stated', value: 5_000_00 },
  hired_non_owned_auto: { status: 'stated', value: 1_000_000_00 },
  contents: { status: 'stated', value: 180_000_00 },
  valuation: { status: 'stated', value: 'replacement_cost' },
  property_deductible: { status: 'stated', value: 1_000_00 },
  off_premises_property: { status: 'stated', value: 10_000_00 },
  business_income: { status: 'stated', value: 12 },
  business_income_waiting_period: { status: 'stated', value: 72 },
  spoilage: { status: 'stated', value: 50_000_00 },
  spoilage_deductible: { status: 'stated', value: 500_00 },
  equipment_breakdown: { status: 'stated', value: true },
  water_backup: { status: 'stated', value: 25_000_00 },
  employee_dishonesty: { status: 'stated', value: 25_000_00 },
  cyber: { status: 'not_included' },
};

const answers: Answers = {
  business_type: 'bakery',
  years_trading: 11,
  annual_sales: 620_000_00,
  contents_value: 180_000_00,
  claims_last_3_years: 0,
  employees: 8,
  rents_premises: true,
  takes_cards: true,
  sells_alcohol: false,
  perishable_stock_value: 35_000_00,
  refrigeration_contract: true,
  staff_trips_per_week: 20,
  driver_checks: true,
  relies_on_equipment: true,
  deep_frying: false,
  property_below_ground: false,
  takes_property_off_site: false,
};

/** The demo client, shared by the tests and the demo workspace. The business is fictional. */
export const juniperStreetBakery = {
  name: 'Juniper Street Bakery',
  currentPremiumCents: 3_476_00,
  currentPolicy,
  answers,
};
