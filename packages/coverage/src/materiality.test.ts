import { expect, it } from 'vitest';

import { itemIds, assess, explanations } from './index.js';
import type { Business, ItemId, Materiality } from './index.js';

const dependent: [
  ItemId,
  keyof Business,
  yes: Materiality,
  no: Materiality,
  notKnown: Materiality,
][] = [
  ['products_aggregate', 'sellsFood', 'high', 'medium', 'medium'],
  ['hired_non_owned_auto', 'staffDriveForWork', 'high', 'low', 'medium'],
  ['valuation', 'reliesOnEquipment', 'high', 'medium', 'medium'],
  ['off_premises_property', 'takesPropertyOffSite', 'high', 'low', 'medium'],
  ['spoilage', 'keepsPerishableStock', 'high', 'low', 'medium'],
  ['equipment_breakdown', 'reliesOnEquipment', 'high', 'low', 'medium'],
  ['water_backup', 'keepsPropertyBelowGround', 'high', 'medium', 'medium'],
  ['employee_dishonesty', 'hasEmployees', 'medium', 'low', 'medium'],
  ['cyber', 'takesCardPayments', 'high', 'medium', 'medium'],
];
const facts = [...new Set(dependent.map(([, fact]) => fact))];

it.each(dependent)('%s depends on %s', (itemId, fact, yes, no, notKnown) => {
  expect(assess(itemId, { [fact]: true }).materiality).toBe(yes);
  expect(assess(itemId, { [fact]: false }).materiality).toBe(no);
  expect(assess(itemId, {}).materiality).toBe(notKnown);
});

it.each<[ItemId, Materiality]>([
  ['each_occurrence', 'high'],
  ['general_aggregate', 'medium'],
  ['damage_to_rented_premises', 'high'],
  ['medical_expenses', 'low'],
  ['contents', 'high'],
  ['property_deductible', 'medium'],
  ['business_income', 'high'],
  ['business_income_waiting_period', 'medium'],
  ['spoilage_deductible', 'medium'],
])('%s is always %s', (itemId, materiality) => {
  expect(assess(itemId, {}).materiality).toBe(materiality);
});

it('gives the reason written for this business', () => {
  expect(assess('spoilage', { keepsPerishableStock: true }).reason).toBe(
    'The business keeps perishable inventory, and one power outage could spoil all of it.',
  );
});

it('writes every sentence in full and promises nothing', () => {
  // Each fact alone reaches every rule.
  const businesses: Business[] = [
    {},
    ...facts.flatMap((fact) => [{ [fact]: true }, { [fact]: false }]),
  ];
  const sentences = [
    ...itemIds.flatMap((itemId) => businesses.map((business) => assess(itemId, business).reason)),
    ...Object.values(explanations),
  ];
  expect(new Set(sentences).size).toBeGreaterThan(40);
  for (const sentence of sentences) {
    expect(sentence).toMatch(/\.$/);
    // The readers are US agents, and the sentences are about the client.
    expect(sentence).not.toMatch(/\b(you|your|cover|stock|fridge|hired|staff)\b|power cut/i);
    expect(sentence).not.toMatch(/fully covered|full coverage|apples to apples|same coverage/i);
  }
});
