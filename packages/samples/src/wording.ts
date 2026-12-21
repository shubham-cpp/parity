import { catalogue, itemIds } from '@parity/coverage';
import type { CoverageItem, ItemId } from '@parity/coverage';

import type { SampleDocument } from './documents.js';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

/** The value as a policy would print it, e.g. "$50,000". Undefined when the policy says nothing. */
function valueText(itemId: ItemId, { answers }: SampleDocument): string | undefined {
  const item: CoverageItem = catalogue[itemId];
  const answer = answers[itemId];
  if (answer.status === 'unknown') return undefined;
  if (answer.status === 'not_included') return 'Not covered';
  switch (item.type) {
    case 'money':
      return usd.format(Number(answer.value) / 100);
    case 'months':
    case 'hours':
      return `${Number(answer.value)} ${item.type}`;
    case 'choice':
      return item.worstToBest.find(({ value }) => value === answer.value)?.label;
    case 'included':
      return 'Included';
  }
}

/** A sentence for an item that is covered, and the words that follow "We do not cover". */
const sentences: Record<ItemId, [covered: (value: string) => string, name: string]> = {
  each_occurrence: [(v) => `We will pay no more than ${v} for each occurrence.`, 'liability'],
  general_aggregate: [(v) => `The general aggregate is ${v} in a policy year.`, 'other claims'],
  products_aggregate: [
    (v) => `For products and completed operations we pay up to ${v} in a policy year.`,
    'products and completed operations',
  ],
  damage_to_rented_premises: [
    (v) => `For damage to premises you rent we pay up to ${v}.`,
    'damage to premises you rent',
  ],
  medical_expenses: [
    (v) => `Medical expenses of visitors are paid up to ${v} for each person.`,
    'medical expenses',
  ],
  hired_non_owned_auto: [
    (v) => `Hired and non-owned autos are covered up to ${v} for each accident.`,
    'hired and non-owned autos',
  ],
  contents: [(v) => `Business personal property is covered up to ${v}.`, 'contents'],
  valuation: [(v) => `Damaged property is valued at ${v.toLowerCase()}.`, 'valuation'],
  property_deductible: [(v) => `The property deductible is ${v} for each claim.`, 'deductibles'],
  off_premises_property: [
    (v) => `Property away from the premises is covered up to ${v}.`,
    'property away from the premises',
  ],
  business_income: [(v) => `Business income is paid for up to ${v}.`, 'business income'],
  business_income_waiting_period: [(v) => `A waiting period of ${v} applies.`, 'waiting periods'],
  spoilage: [(v) => `Spoilage of perishable stock is covered up to ${v}.`, 'spoilage'],
  spoilage_deductible: [(v) => `For spoilage the deductible is ${v}.`, 'spoilage'],
  equipment_breakdown: [() => 'Equipment breakdown is included.', 'equipment breakdown'],
  water_backup: [
    (v) => `Water backup through sewers and drains is covered up to ${v}.`,
    'water backup through sewers and drains',
  ],
  employee_dishonesty: [(v) => `Employee dishonesty is covered up to ${v}.`, 'employee dishonesty'],
  cyber: [(v) => `A cyber incident is covered up to ${v}.`, 'a cyber incident'],
};

interface Entry {
  itemId: ItemId;
  name: string;
  /** The value, or the whole sentence in a letter. */
  text: string;
}

/** What the document prints for one part of the cover. Items it says nothing about are left out. */
export function entriesOf(doc: SampleDocument, part: CoverageItem['part']): Entry[] {
  return itemIds.flatMap((itemId) => {
    const item: CoverageItem = catalogue[itemId];
    const value = valueText(itemId, doc);
    const text = doc.wording?.[itemId] ?? (value && inLayout(itemId, doc, value));
    return item.part === part && text ? [{ itemId, name: item.label, text }] : [];
  });
}

function inLayout(itemId: ItemId, { layout, answers }: SampleDocument, value: string): string {
  const covered = answers[itemId].status === 'stated';
  if (layout === 'letter') {
    const [sentence, name] = sentences[itemId];
    return covered ? sentence(value) : `We do not cover ${name}.`;
  }
  if (layout === 'booklet' && covered && value.startsWith('$')) {
    return itemId.endsWith('deductible') ? `You pay the first ${value}` : `Limit: ${value}`;
  }
  return value;
}
