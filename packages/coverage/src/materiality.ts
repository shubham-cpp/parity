import type { ItemId } from './catalogue.js';

/** Facts that decide what matters. Leave a fact out when it is not known; never guess `false`. */
export interface Business {
  sellsFood?: boolean;
  staffDriveForWork?: boolean;
  keepsPerishableStock?: boolean;
  reliesOnEquipment?: boolean;
  takesPropertyOffSite?: boolean;
  keepsPropertyBelowGround?: boolean;
  hasEmployees?: boolean;
  takesCardPayments?: boolean;
}

export const materialities = ['high', 'medium', 'low'] as const;
export type Materiality = (typeof materialities)[number];

interface Verdict {
  materiality: Materiality;
  /** Shown to the user. */
  reason: string;
}

/** The first rule whose fact matches applies. The last one has no fact, so there is always a match. */
type Rules = readonly [...({ fact: keyof Business; is: boolean } & Verdict)[], Verdict];

const rules: Record<ItemId, Rules> = {
  each_occurrence: [
    { materiality: 'high', reason: 'One serious injury claim can use up this whole limit.' },
  ],
  general_aggregate: [
    { materiality: 'medium', reason: 'Several claims in one year all draw on this one total.' },
  ],
  products_aggregate: [
    {
      fact: 'sellsFood',
      is: true,
      materiality: 'high',
      reason:
        'The business sells food, and claims from customers it makes sick are paid from this limit.',
    },
    {
      materiality: 'medium',
      reason: 'Claims about anything the business sells are paid from this limit.',
    },
  ],
  damage_to_rented_premises: [
    {
      materiality: 'high',
      reason:
        'The business rents its premises, so the landlord could make a claim against it after a fire.',
    },
  ],
  medical_expenses: [
    {
      materiality: 'low',
      reason: 'This pays small bills. Larger injury claims use the main liability limit.',
    },
  ],
  hired_non_owned_auto: [
    {
      fact: 'staffDriveForWork',
      is: true,
      materiality: 'high',
      reason:
        'Employees drive their own or rented vehicles for work, and an accident could lead to a claim against the business.',
    },
    {
      fact: 'staffDriveForWork',
      is: false,
      materiality: 'low',
      reason: 'Employees do not drive their own or rented vehicles for work.',
    },
    { materiality: 'medium', reason: 'This matters if anyone drives for work, even for errands.' },
  ],
  contents: [
    {
      materiality: 'high',
      reason: 'After a fire, this is what pays to replace the equipment and inventory.',
    },
  ],
  valuation: [
    {
      fact: 'reliesOnEquipment',
      is: true,
      materiality: 'high',
      reason:
        'The business relies on its equipment, and actual cash value would pay less than the price of replacing it.',
    },
    {
      materiality: 'medium',
      reason: 'Actual cash value pays less for older items than it costs to replace them.',
    },
  ],
  property_deductible: [
    {
      materiality: 'medium',
      reason: 'The business pays this amount itself on each property claim.',
    },
  ],
  off_premises_property: [
    {
      fact: 'takesPropertyOffSite',
      is: true,
      materiality: 'high',
      reason:
        'Inventory or equipment is taken to other places, where the main property coverage stops.',
    },
    {
      fact: 'takesPropertyOffSite',
      is: false,
      materiality: 'low',
      reason: 'Inventory and equipment are not taken to other places.',
    },
    {
      materiality: 'medium',
      reason: 'This matters if inventory or equipment ever leaves the premises.',
    },
  ],
  business_income: [
    {
      materiality: 'high',
      reason: 'Rent and wages still have to be paid while the business is closed.',
    },
  ],
  business_income_waiting_period: [
    {
      materiality: 'medium',
      reason: 'The business carries the lost income itself during this time.',
    },
  ],
  spoilage: [
    {
      fact: 'keepsPerishableStock',
      is: true,
      materiality: 'high',
      reason:
        'The business keeps perishable inventory, and one power outage could spoil all of it.',
    },
    {
      fact: 'keepsPerishableStock',
      is: false,
      materiality: 'low',
      reason: 'The business keeps no perishable inventory.',
    },
    {
      materiality: 'medium',
      reason: 'This matters if anything is kept in a refrigerator or freezer.',
    },
  ],
  spoilage_deductible: [
    {
      materiality: 'medium',
      reason: 'The business pays this amount itself on each spoilage claim.',
    },
  ],
  equipment_breakdown: [
    {
      fact: 'reliesOnEquipment',
      is: true,
      materiality: 'high',
      reason:
        'Work stops when key equipment fails, and ordinary property coverage leaves that out.',
    },
    {
      fact: 'reliesOnEquipment',
      is: false,
      materiality: 'low',
      reason: 'The business can keep working when a piece of equipment fails.',
    },
    { materiality: 'medium', reason: 'This matters if a broken machine would stop the work.' },
  ],
  water_backup: [
    {
      fact: 'keepsPropertyBelowGround',
      is: true,
      materiality: 'high',
      reason: 'Inventory or equipment is kept below ground, where a backed-up drain floods first.',
    },
    {
      fact: 'keepsPropertyBelowGround',
      is: false,
      materiality: 'medium',
      reason:
        'Floor drains can back up at ground level too, even when nothing is kept below ground.',
    },
    {
      materiality: 'medium',
      reason: 'Ordinary property coverage leaves out damage from a backed-up drain.',
    },
  ],
  employee_dishonesty: [
    {
      fact: 'hasEmployees',
      is: false,
      materiality: 'low',
      reason: 'The business has no employees.',
    },
    { materiality: 'medium', reason: 'Ordinary theft coverage leaves out theft by employees.' },
  ],
  cyber: [
    {
      fact: 'takesCardPayments',
      is: true,
      materiality: 'high',
      reason: 'The business takes card payments, so a breach could expose customer data.',
    },
    { materiality: 'medium', reason: 'Most businesses hold some customer or employee data.' },
  ],
};

/** How much an item matters to this business, and the sentence that says why. */
export function assess(itemId: ItemId, business: Business): Verdict {
  for (const rule of rules[itemId]) {
    if (!('fact' in rule) || business[rule.fact] === rule.is) {
      return { materiality: rule.materiality, reason: rule.reason };
    }
  }
  throw new Error(`No materiality rule applies to ${itemId}`);
}
