import type { ItemId } from './catalogue.js';

/** Facts that decide what matters. Leave a fact out when it is not known; never guess `false`. */
export interface Business {
  sellsFood?: boolean;
  rentsPremises?: boolean;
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
      reason: 'You sell food, and claims from customers made ill by it are paid from this limit.',
    },
    { materiality: 'medium', reason: 'Claims about anything you sell are paid from this limit.' },
  ],
  damage_to_rented_premises: [
    {
      fact: 'rentsPremises',
      is: true,
      materiality: 'high',
      reason: 'You rent your premises, so your landlord could claim against you after a fire.',
    },
    {
      fact: 'rentsPremises',
      is: false,
      materiality: 'low',
      reason: 'You do not rent your premises, so this is unlikely to be used.',
    },
    { materiality: 'medium', reason: 'This matters if you rent any part of your premises.' },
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
        'Your staff drive their own or hired vehicles for work, and an accident could lead to a claim against the business.',
    },
    {
      fact: 'staffDriveForWork',
      is: false,
      materiality: 'low',
      reason: 'Your staff do not drive their own or hired vehicles for work.',
    },
    { materiality: 'medium', reason: 'This matters if anyone drives for work, even for errands.' },
  ],
  contents: [
    {
      materiality: 'high',
      reason: 'After a fire, this is what pays to replace your equipment and stock.',
    },
  ],
  valuation: [
    {
      fact: 'reliesOnEquipment',
      is: true,
      materiality: 'high',
      reason:
        'You rely on your equipment, and actual cash value would pay less than the price of replacing it.',
    },
    {
      materiality: 'medium',
      reason: 'Actual cash value pays less for older items than it costs to replace them.',
    },
  ],
  property_deductible: [
    { materiality: 'medium', reason: 'You pay this amount yourself on each property claim.' },
  ],
  off_premises_property: [
    {
      fact: 'takesPropertyOffSite',
      is: true,
      materiality: 'high',
      reason: 'You take stock or equipment to other places, where the main contents cover stops.',
    },
    {
      fact: 'takesPropertyOffSite',
      is: false,
      materiality: 'low',
      reason: 'You do not take stock or equipment to other places.',
    },
    {
      materiality: 'medium',
      reason: 'This matters if stock or equipment ever leaves the premises.',
    },
  ],
  business_income: [
    { materiality: 'high', reason: 'Rent and wages still have to be paid while you are closed.' },
  ],
  business_income_waiting_period: [
    { materiality: 'medium', reason: 'You carry the lost income yourself during this time.' },
  ],
  spoilage: [
    {
      fact: 'keepsPerishableStock',
      is: true,
      materiality: 'high',
      reason: 'You keep perishable stock, and one power cut could spoil all of it.',
    },
    {
      fact: 'keepsPerishableStock',
      is: false,
      materiality: 'low',
      reason: 'You do not keep perishable stock.',
    },
    { materiality: 'medium', reason: 'This matters if you keep anything in a fridge or freezer.' },
  ],
  spoilage_deductible: [
    { materiality: 'medium', reason: 'You pay this amount yourself on each spoilage claim.' },
  ],
  equipment_breakdown: [
    {
      fact: 'reliesOnEquipment',
      is: true,
      materiality: 'high',
      reason:
        'Your work stops when key equipment fails, and ordinary property cover leaves that out.',
    },
    {
      fact: 'reliesOnEquipment',
      is: false,
      materiality: 'low',
      reason: 'You can keep working when a piece of equipment fails.',
    },
    { materiality: 'medium', reason: 'This matters if a broken machine would stop your work.' },
  ],
  water_backup: [
    {
      fact: 'keepsPropertyBelowGround',
      is: true,
      materiality: 'high',
      reason: 'You keep stock or equipment below ground, where a backed-up drain floods first.',
    },
    {
      fact: 'keepsPropertyBelowGround',
      is: false,
      materiality: 'low',
      reason: 'You keep nothing below ground, so a backed-up drain would do less damage.',
    },
    { materiality: 'medium', reason: 'A backed-up drain is left out of ordinary property cover.' },
  ],
  employee_dishonesty: [
    {
      fact: 'hasEmployees',
      is: false,
      materiality: 'low',
      reason: 'You have no employees.',
    },
    { materiality: 'medium', reason: 'Ordinary theft cover leaves out theft by your own staff.' },
  ],
  cyber: [
    {
      fact: 'takesCardPayments',
      is: true,
      materiality: 'high',
      reason: 'You take card payments, so a breach could expose customer data.',
    },
    { materiality: 'medium', reason: 'Most businesses hold some customer or staff data.' },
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
