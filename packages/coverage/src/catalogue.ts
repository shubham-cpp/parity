type Cover =
  | 'contents'
  | 'off_premises_property'
  | 'equipment_breakdown'
  | 'water_backup'
  | 'business_income'
  | 'spoilage';

/**
 * The covers that pay for damaged property. The standard form (BP 00 03) applies the policy's
 * deductible and valuation to all of them, not only to contents. Left out: business income, which
 * has no deductible; employee dishonesty, where the form caps the deductible; and spoilage and
 * cyber, whose endorsements set their own.
 */
const propertyDamage = [
  'contents',
  'off_premises_property',
  'equipment_breakdown',
  'water_backup',
] as const satisfies readonly Cover[];

interface ItemBase {
  /**
   * The label and the explanation are part of the request to the AI, and the sample PDFs print the
   * label. What people read on the screen is in `wording.ts`, so it can change without new
   * recordings.
   */
  label: string;
  part: 'liability' | 'property';
  explanation: string;
  /** The covers this is a condition of. Without any of them it means nothing. */
  termOf?: readonly Cover[];
}

/** How an item is measured. Each type carries only the direction that makes sense for it. */
type Measure =
  | { type: 'money'; better: 'higher' | 'lower' } // integer cents
  | { type: 'months'; better: 'higher' }
  | { type: 'hours'; better: 'lower' }
  | { type: 'choice'; worstToBest: readonly { value: string; label: string }[] }
  | { type: 'included' }; // there or not, with no amount

export type CoverageItem = ItemBase & Measure;

/** Everything Parity compares, in the order it is shown. */
export const catalogue = {
  each_occurrence: {
    label: 'Liability, each occurrence',
    part: 'liability',
    explanation: 'The most paid for one accident that injures someone or damages their property.',
    type: 'money',
    better: 'higher',
  },
  general_aggregate: {
    label: 'General aggregate',
    part: 'liability',
    explanation:
      'The most paid for all liability claims in a policy year, apart from claims about products you sold or work you finished.',
    type: 'money',
    better: 'higher',
  },
  products_aggregate: {
    label: 'Products and completed operations',
    part: 'liability',
    explanation:
      'The most paid in a policy year for harm caused by what you sold or work you finished.',
    type: 'money',
    better: 'higher',
  },
  damage_to_rented_premises: {
    label: 'Damage to rented premises',
    part: 'liability',
    explanation: 'Pays your landlord if you are responsible for fire damage to the space you rent.',
    type: 'money',
    better: 'higher',
  },
  medical_expenses: {
    label: 'Medical expenses',
    part: 'liability',
    explanation:
      'Pays small medical bills for a visitor hurt at your business, whoever is at fault.',
    type: 'money',
    better: 'higher',
  },
  hired_non_owned_auto: {
    label: 'Hired and non-owned auto',
    part: 'liability',
    explanation:
      'Protects the business if someone causes an accident while driving a rented or employee-owned vehicle for work. It does not pay for damage to that vehicle.',
    type: 'money',
    better: 'higher',
  },
  contents: {
    label: 'Contents',
    part: 'property',
    explanation: 'The most paid for your equipment, furniture and stock after a fire or theft.',
    type: 'money',
    better: 'higher',
  },
  valuation: {
    label: 'How damaged property is valued',
    part: 'property',
    explanation:
      'Replacement cost pays for a new equivalent. Actual cash value takes off money for age and wear.',
    type: 'choice',
    worstToBest: [
      { value: 'actual_cash_value', label: 'Actual cash value' },
      { value: 'replacement_cost', label: 'Replacement cost' },
    ],
    termOf: propertyDamage,
  },
  property_deductible: {
    label: 'Property deductible',
    part: 'property',
    explanation: 'The part of each property claim you pay yourself.',
    type: 'money',
    better: 'lower',
    termOf: propertyDamage,
  },
  off_premises_property: {
    label: 'Property away from your premises',
    part: 'property',
    explanation: 'Covers your equipment and stock in transit or at a place you do not own or rent.',
    type: 'money',
    better: 'higher',
  },
  business_income: {
    label: 'Business income',
    part: 'property',
    explanation:
      'Replaces lost income while insured damage keeps you closed, up to this many months.',
    type: 'months',
    better: 'higher',
  },
  business_income_waiting_period: {
    label: 'Business income waiting period',
    part: 'property',
    explanation: 'How long you must be closed before lost income starts to be paid.',
    type: 'hours',
    better: 'lower',
    termOf: ['business_income'],
  },
  spoilage: {
    label: 'Spoilage',
    part: 'property',
    explanation: 'Pays for stock that goes bad after a power cut or a refrigerator breakdown.',
    type: 'money',
    better: 'higher',
  },
  spoilage_deductible: {
    label: 'Spoilage deductible',
    part: 'property',
    explanation: 'The part of each spoilage claim you pay yourself.',
    type: 'money',
    better: 'lower',
    termOf: ['spoilage'],
  },
  equipment_breakdown: {
    label: 'Equipment breakdown',
    part: 'property',
    explanation:
      'Repairs equipment after an electrical or mechanical failure, which ordinary property cover leaves out.',
    type: 'included',
  },
  water_backup: {
    label: 'Water backup',
    part: 'property',
    explanation: 'Pays for damage when a drain or sewer backs up into your premises.',
    type: 'money',
    better: 'higher',
  },
  employee_dishonesty: {
    label: 'Employee dishonesty',
    part: 'property',
    explanation: 'Pays back money or stock stolen by someone who works for you.',
    type: 'money',
    better: 'higher',
  },
  cyber: {
    label: 'Cyber incident',
    part: 'property',
    explanation: 'Helps pay for a data breach or a hacked system, such as notifying customers.',
    type: 'money',
    better: 'higher',
  },
} as const satisfies Record<string, CoverageItem>;

export type ItemId = keyof typeof catalogue;

/** Whether the text is the id of a catalogue item. */
export const isItemId = (id: string): id is ItemId => Object.hasOwn(catalogue, id);

export const itemIds = Object.keys(catalogue).filter(isItemId);

type StatedValue<I extends ItemId> = I extends ItemId
  ? (typeof catalogue)[I] extends { worstToBest: readonly { value: infer Choice }[] }
    ? Choice
    : (typeof catalogue)[I] extends { type: 'included' }
      ? true
      : number
  : never;

/**
 * What a policy says about one item. `unknown` means we could not tell, which is never the same as
 * `not_included`. A deductible or waiting period of nothing is stated as 0.
 */
export type Value<I extends ItemId = ItemId> =
  | { status: 'stated'; value: StatedValue<I> }
  | { status: 'not_included' }
  | { status: 'unknown' };

/** A value for every item, so that nothing can be left out by accident. */
export type Policy = { readonly [I in ItemId]: Value<I> };
