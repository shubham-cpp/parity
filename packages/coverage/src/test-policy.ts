import type { ItemId, Policy, Value } from './index.js';

export const stated = <V>(value: V) => ({ status: 'stated', value }) as const;

const base: Policy = {
  each_occurrence: stated(1_000_000_00),
  general_aggregate: stated(2_000_000_00),
  products_aggregate: stated(2_000_000_00),
  damage_to_rented_premises: stated(100_000_00),
  medical_expenses: stated(5_000_00),
  hired_non_owned_auto: stated(1_000_000_00),
  contents: stated(100_000_00),
  valuation: stated('replacement_cost'),
  property_deductible: stated(1_000_00),
  off_premises_property: stated(10_000_00),
  business_income: stated(12),
  business_income_waiting_period: stated(72),
  spoilage: stated(50_000_00),
  spoilage_deductible: stated(500_00),
  equipment_breakdown: stated(true),
  water_backup: stated(25_000_00),
  employee_dishonesty: stated(25_000_00),
  cyber: stated(50_000_00),
};

/** An ordinary policy with some items changed. */
export const policyWith = (changes: Partial<Record<ItemId, Value>>) =>
  // SAFETY: a test may give an item a value of another item, and the code under test reads that as unknown.
  ({ ...base, ...changes }) as Policy;
