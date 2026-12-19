import { expect, it } from 'vitest';
import { assess, itemIds, type Business, type ItemId, type Materiality } from './index.js';

it.each<[ItemId, keyof Business, yes: Materiality, no: Materiality, notKnown: Materiality]>([
  ['products_aggregate', 'sellsFood', 'high', 'medium', 'medium'],
  ['damage_to_rented_premises', 'rentsPremises', 'high', 'low', 'medium'],
  ['hired_non_owned_auto', 'staffDriveForWork', 'high', 'low', 'medium'],
  ['valuation', 'reliesOnEquipment', 'high', 'medium', 'medium'],
  ['off_premises_property', 'takesPropertyOffSite', 'high', 'low', 'medium'],
  ['spoilage', 'keepsPerishableStock', 'high', 'low', 'medium'],
  ['equipment_breakdown', 'reliesOnEquipment', 'high', 'low', 'medium'],
  ['water_backup', 'keepsPropertyBelowGround', 'high', 'low', 'medium'],
  ['employee_dishonesty', 'hasEmployees', 'medium', 'low', 'medium'],
  ['cyber', 'takesCardPayments', 'high', 'medium', 'medium'],
])('%s depends on %s', (itemId, fact, yes, no, notKnown) => {
  expect(assess(itemId, { [fact]: true }).materiality).toBe(yes);
  expect(assess(itemId, { [fact]: false }).materiality).toBe(no);
  expect(assess(itemId, {}).materiality).toBe(notKnown);
});

it.each<[ItemId, Materiality]>([
  ['each_occurrence', 'high'],
  ['general_aggregate', 'medium'],
  ['medical_expenses', 'low'],
  ['contents', 'high'],
  ['property_deductible', 'medium'],
  ['business_income', 'high'],
  ['business_income_waiting_period', 'medium'],
  ['spoilage_deductible', 'medium'],
])('%s is always %s', (itemId, materiality) => {
  expect(assess(itemId, {}).materiality).toBe(materiality);
});

it('explains each level with its own sentence and promises nothing', () => {
  expect(assess('spoilage', { keepsPerishableStock: true }).reason).toBe(
    'You keep perishable stock, and one power cut could spoil all of it.',
  );
  for (const itemId of itemIds) {
    const { reason } = assess(itemId, {});
    expect(reason).toMatch(/\.$/);
    expect(reason).not.toMatch(/fully covered|apples to apples/i);
  }
});
