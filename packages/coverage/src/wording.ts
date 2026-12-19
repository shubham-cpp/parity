import { catalogue, type ItemId } from './catalogue.js';

/** Where US agents use another name than the one in the catalogue. */
const labels: Partial<Record<ItemId, string>> = {
  contents: 'Business personal property',
  off_premises_property: 'Off-premises property',
};

/** The name of an item on the screen. */
export const labelOf = (itemId: ItemId): string => labels[itemId] ?? catalogue[itemId].label;

/**
 * What an item is, for someone who has never read a policy. Like the reasons in `materiality.ts`, they
 * are about "the business", so that the agent and the owner can read the same sentence.
 */
export const explanations: Record<ItemId, string> = {
  each_occurrence: 'The most paid for one accident that injures someone or damages their property.',
  general_aggregate:
    'The most paid for all liability claims in a policy year, apart from claims about products sold or work finished.',
  products_aggregate:
    'The most paid in a policy year for harm caused by what the business sold or work it finished.',
  damage_to_rented_premises:
    'Pays the landlord if the business is responsible for fire damage to the space it rents.',
  medical_expenses:
    'Pays small medical bills for a visitor hurt at the business, whoever is at fault.',
  hired_non_owned_auto:
    'Protects the business if someone causes an accident while driving a rented or employee-owned vehicle for work. It does not pay for damage to that vehicle.',
  contents:
    'The most paid for equipment, furniture and inventory after a fire or theft. Some policies call this contents or BPP.',
  valuation:
    'Replacement cost pays for a new equivalent. Actual cash value takes off money for age and wear.',
  property_deductible: 'The part of each property claim that the business pays itself.',
  off_premises_property:
    'Covers equipment and inventory in transit, or at a place the business does not own or rent.',
  business_income:
    'Replaces lost income while insured damage keeps the business closed, up to this many months.',
  business_income_waiting_period:
    'How long the business must be closed before lost income starts to be paid.',
  spoilage: 'Pays for inventory that goes bad after a power outage or a refrigerator breakdown.',
  spoilage_deductible: 'The part of each spoilage claim that the business pays itself.',
  equipment_breakdown:
    'Repairs equipment after an electrical or mechanical failure, which ordinary property coverage leaves out.',
  water_backup: 'Pays for damage when a drain or sewer backs up into the premises.',
  employee_dishonesty: 'Pays back money or inventory stolen by an employee.',
  cyber: 'Helps pay for a data breach or a hacked system, such as notifying customers.',
};
