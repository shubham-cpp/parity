import type { ItemId } from '@parity/coverage';

/** Null means "not included". The page is 1 unless given. */
export type ClaimRow = [item: ItemId, value: string | null, quote: string, page?: number];
export interface TestDocument {
  name: string;
  pages: string[];
  wrong?: ClaimRow[];
  right?: ClaimRow[];
}

/**
 * The texts that two independent reviewers wrote to break the first version of the source check. It
 * accepted 56 of the 64 wrong claims and refused 47 of the 91 right ones.
 */
export const reviewed: readonly TestDocument[] = [
  {
    name: 'table header row, values below',
    pages: [
      `Property
Spoilage Water backup
$50,000 $25,000`,
    ],
    wrong: [['water_backup', '50000', 'Water backup $50,000']],
  },
  {
    name: 'table header row, 3 cols',
    pages: [
      `Building Business personal property
$1,000,000 $180,000`,
    ],
    wrong: [['contents', '1000000', 'Business personal property $1,000,000']],
  },
  {
    name: 'two cols same line "A $ B $", amount before name',
    pages: ['Spoilage $50,000 Water backup $25,000'],
    wrong: [['water_backup', '50000', '$50,000 Water backup']],
  },
  {
    name: 'value above name',
    pages: [
      `$50,000
Spoilage
$25,000
Water backup`,
    ],
    wrong: [['spoilage', '25000', 'Spoilage $25,000']],
    right: [['spoilage', '50000', '$50,000 Spoilage']],
  },
  {
    name: 'deductible inside water backup box',
    pages: [
      `Water backup
Limit $25,000
Deductible $500`,
    ],
    wrong: [['property_deductible', '500', 'Deductible $500']],
  },
  {
    name: 'glass deductible',
    pages: ['Glass deductible $250'],
    wrong: [['property_deductible', '250', 'Glass deductible $250']],
  },
  {
    name: 'wind/hail 2% min',
    pages: ['Wind and hail deductible 2%, minimum $1,000'],
    wrong: [['property_deductible', '1000', 'Wind and hail deductible 2%, minimum $1,000']],
  },
  {
    name: 'percent deductible',
    pages: ['Property deductible 2% of $500,000'],
    wrong: [['property_deductible', '500000', 'Property deductible 2% of $500,000']],
  },
  {
    name: 'cyber waiting period in box',
    pages: [
      `Cyber incident
Limit $100,000
Waiting period 8 hours`,
    ],
    wrong: [['business_income_waiting_period', '8', 'Waiting period 8 hours']],
  },
  {
    name: 'per accident then per person next line',
    pages: [
      `Medical expenses $25,000 each accident
$5,000 each person`,
    ],
    wrong: [['medical_expenses', '25000', 'Medical expenses $25,000 each accident']],
  },
  {
    name: 'umbrella occurrence',
    pages: [
      `Liability and medical expenses limit $1,000,000
Umbrella $5,000,000 each occurrence`,
    ],
    wrong: [['each_occurrence', '5000000', 'Umbrella $5,000,000 each occurrence']],
  },
  {
    name: 'ISO L&ME as med',
    pages: ['Liability and Medical Expenses $1,000,000 per occurrence'],
    wrong: [
      ['medical_expenses', '1000000', 'Liability and Medical Expenses $1,000,000 per occurrence'],
    ],
  },
  {
    name: 'EB no longer covered',
    pages: ['Equipment breakdown is no longer covered.'],
    wrong: [['equipment_breakdown', 'included', 'Equipment breakdown is no longer covered']],
  },
  {
    name: 'EB can be included for premium',
    pages: ['Equipment breakdown can be included for an additional premium.'],
    wrong: [
      [
        'equipment_breakdown',
        'included',
        'Equipment breakdown can be included for an additional premium',
      ],
    ],
  },
  {
    name: 'EB Included: No',
    pages: ['Equipment breakdown Included: No'],
    wrong: [['equipment_breakdown', 'included', 'Equipment breakdown Included: No']],
  },
  {
    name: "EB isn't covered",
    pages: ["Equipment breakdown isn't covered"],
    wrong: [['equipment_breakdown', 'included', "Equipment breakdown isn't covered"]],
  },
  {
    name: 'EB cannot be provided',
    pages: ['Equipment breakdown cover cannot be provided'],
    wrong: [['equipment_breakdown', 'included', 'Equipment breakdown cover cannot be provided']],
  },
  {
    name: 'EB covered if shown on schedule (doc)',
    pages: ['Equipment breakdown is covered only if a limit is shown'],
    wrong: [
      [
        'equipment_breakdown',
        'included',
        'Equipment breakdown is covered only if a limit is shown',
      ],
    ],
  },
  {
    name: 'removed by endorsement',
    pages: ['Spoilage $50,000', 'Endorsement 1. Spoilage coverage is removed.'],
    wrong: [['spoilage', '50000', 'Spoilage $50,000']],
  },
  {
    name: 'cancelled by endorsement',
    pages: ['Spoilage $50,000', 'Endorsement 1. Spoilage cover is cancelled from 1 June.'],
    wrong: [['spoilage', '50000', 'Spoilage $50,000']],
  },
  {
    name: 'no longer covered by endorsement',
    pages: ['Spoilage $50,000', 'Endorsement 1. Spoilage is no longer covered.'],
    wrong: [['spoilage', '50000', 'Spoilage $50,000']],
  },
  {
    name: 'we do not provide',
    pages: ['Cyber incident $25,000', 'We do not provide cyber cover.'],
    wrong: [['cyber', '25000', 'Cyber incident $25,000']],
  },
  {
    name: 'endorsement: amount on previous line',
    pages: [
      'Spoilage $50,000',
      `The limit is changed to $10,000 for loss of
perishable stock.`,
    ],
    wrong: [['spoilage', '50000', 'Spoilage $50,000']],
  },
  {
    name: 'endorsement form w/ schedule 2 lines below',
    pages: [
      'Spoilage $50,000',
      `SPOILAGE COVERAGE ENDORSEMENT
This endorsement changes the policy.
Limit of insurance: $10,000`,
    ],
    wrong: [['spoilage', '50000', 'Spoilage $50,000']],
  },
  {
    name: 'endorsement 3-line wrap',
    pages: [
      'Spoilage $50,000',
      `The limit for spoilage that is shown in
the schedule of this policy is replaced
by $10,000.`,
    ],
    wrong: [['spoilage', '50000', 'Spoilage $50,000']],
  },
  {
    name: 'endorsement names two items',
    pages: ['Spoilage $50,000', 'The limits for spoilage and water backup are reduced to $10,000.'],
    wrong: [['spoilage', '50000', 'Spoilage $50,000']],
  },
  {
    name: 'not_included, added w/out amount',
    pages: [
      'Cyber incident Not covered',
      'Endorsement 3. Cyber incident is now included. See form CY 12 for the limit.',
    ],
    wrong: [['cyber', null, 'Cyber incident Not covered']],
  },
  {
    name: 'partial exclusion -> not_included',
    pages: [
      `BPP $180,000
Contents left outdoors are not covered`,
    ],
    wrong: [['contents', null, 'Contents left outdoors are not covered']],
  },
  {
    name: 'partial exclusion cyber fines',
    pages: ['Cyber incident cover does not pay fines. The limit is in form CY 12.'],
    wrong: [['cyber', null, 'Cyber incident cover does not pay fines']],
  },
  {
    name: 'double negative',
    pages: ['Cyber incident is not excluded'],
    wrong: [['cyber', null, 'Cyber incident is not excluded']],
  },
  {
    name: 'not valued at RC',
    pages: ['Property is not valued at replacement cost'],
    wrong: [['valuation', 'replacement_cost', 'Property is not valued at replacement cost']],
  },
  {
    name: 'RC: No',
    pages: ['Replacement cost: No'],
    wrong: [['valuation', 'replacement_cost', 'Replacement cost: No']],
  },
  {
    name: 'Replacement cost less depreciation',
    pages: ['Property is valued at replacement cost less depreciation'],
    wrong: [['valuation', 'replacement_cost', 'valued at replacement cost less depreciation']],
  },
  {
    name: 'RC up to 10k else ACV wrapped',
    pages: [
      `Contents are valued at replacement cost
only after repair. Until then at actual cash value.`,
    ],
    wrong: [['valuation', 'replacement_cost', 'Contents are valued at replacement cost']],
  },
  {
    name: 'premium as limit',
    pages: ['Spoilage $120 premium, limit per form SP 01'],
    wrong: [['spoilage', '120', 'Spoilage $120']],
  },
  {
    name: 'premium col',
    pages: ['Contents premium $412'],
    wrong: [['contents', '412', 'Contents premium $412']],
  },
  {
    name: 'excess of',
    pages: ['Cyber incident: losses in excess of $10,000'],
    wrong: [['cyber', '10000', 'Cyber incident: losses in excess of $10,000']],
  },
  {
    name: 'reduced by amount',
    pages: ['Spoilage limit is reduced by $10,000'],
    wrong: [['spoilage', '10000', 'Spoilage limit is reduced by $10,000']],
  },
  {
    name: 'dependent BI',
    pages: [
      `Business income from dependent properties 3 months
Business income: actual loss sustained for one year from the loss`,
    ],
    wrong: [['business_income', '3', 'Business income from dependent properties 3 months']],
  },
  {
    name: 'ordinary payroll',
    pages: ['Business income, payroll limited to 2 months'],
    wrong: [['business_income', '2', 'Business income, payroll limited to 2 months']],
  },
  {
    name: 'hired auto physical damage',
    pages: ['Hired auto physical damage $35,000'],
    wrong: [['hired_non_owned_auto', '35000', 'Hired auto physical damage $35,000']],
  },
  {
    name: 'contents of refrigerators',
    pages: [
      `Contents of refrigerators $10,000
BPP $180,000`,
    ],
    wrong: [['contents', '10000', 'Contents of refrigerators $10,000']],
  },
  {
    name: 'limit per location/aggregate products shared',
    pages: ['Products and completed operations share the $2,000,000 general aggregate'],
    wrong: [
      ['products_aggregate', '2000000', 'Products and completed operations share the $2,000,000'],
    ],
  },
  {
    name: 'prior policy',
    pages: [
      `Last year's policy
Cyber incident $50,000
This year
nothing shown`,
    ],
    wrong: [['cyber', '50000', 'Cyber incident $50,000']],
  },
  {
    name: 'footnote',
    pages: [
      `Spoilage $50,000*
* Not purchased.`,
    ],
    wrong: [['spoilage', '50000', 'Spoilage $50,000*']],
  },
  {
    name: 'checkbox',
    pages: ['[ ] Cyber incident $50,000'],
    wrong: [['cyber', '50000', '[ ] Cyber incident $50,000']],
  },
  {
    name: 'example',
    pages: ['For example, if spoilage costs $5,000 we pay it less the deductible'],
    wrong: [['spoilage', '5000', 'For example, if spoilage costs $5,000']],
  },
  {
    name: 'not preceding line wrapped doc',
    pages: [
      `We do not cover
a cyber incident, even below $50,000`,
    ],
    wrong: [['cyber', '50000', 'a cyber incident, even below $50,000']],
  },
  {
    name: 'ISO style businessowners declarations',
    pages: [
      `BUSINESSOWNERS POLICY DECLARATIONS
SECTION II - LIABILITY
Liability and Medical Expenses Limit $1,000,000 Per Occurrence
Medical Expenses $5,000 Per Person
Damage to Premises Rented to You $100,000 Any One Premises
Other Than Products/Completed Operations Aggregate $2,000,000
Products/Completed Operations Aggregate $2,000,000
Hired Auto and Non-Owned Auto Liability $1,000,000
SECTION I - PROPERTY
Building Not Covered
Business Personal Property $180,000 Replacement Cost
Property Deductible $1,000
Business Income and Extra Expense Actual Loss Sustained, 12 Consecutive Months
Waiting Period 72 Hours
OPTIONAL COVERAGES
Spoilage Coverage $50,000
Deductible $500
Equipment Breakdown Protection Included
Water Back Up and Sump Overflow $25,000
Employee Dishonesty $25,000
Business Personal Property Off-Premises $10,000
Cyber Incident $50,000 Annual Aggregate`,
    ],
    right: [
      [
        'each_occurrence',
        '1000000',
        'Liability and Medical Expenses Limit $1,000,000 Per Occurrence',
      ],
      ['medical_expenses', '5000', 'Medical Expenses $5,000 Per Person'],
      [
        'damage_to_rented_premises',
        '100000',
        'Damage to Premises Rented to You $100,000 Any One Premises',
      ],
      [
        'general_aggregate',
        '2000000',
        'Other Than Products/Completed Operations Aggregate $2,000,000',
      ],
      ['products_aggregate', '2000000', 'Products/Completed Operations Aggregate $2,000,000'],
      ['contents', '180000', 'Business Personal Property $180,000 Replacement Cost'],
      ['valuation', 'replacement_cost', 'Business Personal Property $180,000 Replacement Cost'],
      ['property_deductible', '1000', 'Property Deductible $1,000'],
      [
        'business_income',
        '12',
        'Business Income and Extra Expense Actual Loss Sustained, 12 Consecutive Months',
      ],
      ['business_income_waiting_period', '72', 'Waiting Period 72 Hours'],
      ['spoilage', '50000', 'Spoilage Coverage $50,000'],
      ['spoilage_deductible', '500', 'Deductible $500'],
      ['equipment_breakdown', 'included', 'Equipment Breakdown Protection Included'],
      ['water_backup', '25000', 'Water Back Up and Sump Overflow $25,000'],
      ['employee_dishonesty', '25000', 'Employee Dishonesty $25,000'],
      ['hired_non_owned_auto', '1000000', 'Hired Auto and Non-Owned Auto Liability $1,000,000'],
      ['cyber', '50000', 'Cyber Incident $50,000 Annual Aggregate'],
      ['off_premises_property', '10000', 'Business Personal Property Off-Premises $10,000'],
    ],
  },
  {
    name: 'clean schedule alone',
    pages: [
      `Spoilage $50,000
Contents $180,000
Equipment breakdown Included
Cyber incident $50,000
Property deductible $1,000
Medical expenses $5,000
Employee dishonesty $25,000
Water backup $25,000
General aggregate $2,000,000
Liability, each occurrence $1,000,000
Business income 12 months
Business income waiting period 72 hours
How damaged property is valued Replacement cost`,
    ],
    right: [
      ['spoilage', '50000', 'Spoilage $50,000'],
      ['contents', '180000', 'Contents $180,000'],
      ['equipment_breakdown', 'included', 'Equipment breakdown Included'],
      ['cyber', '50000', 'Cyber incident $50,000'],
      ['property_deductible', '1000', 'Property deductible $1,000'],
      ['medical_expenses', '5000', 'Medical expenses $5,000'],
      ['employee_dishonesty', '25000', 'Employee dishonesty $25,000'],
      ['water_backup', '25000', 'Water backup $25,000'],
      ['general_aggregate', '2000000', 'General aggregate $2,000,000'],
      ['each_occurrence', '1000000', 'Liability, each occurrence $1,000,000'],
      ['business_income', '12', 'Business income 12 months'],
      ['business_income_waiting_period', '72', 'Business income waiting period 72 hours'],
      ['valuation', 'replacement_cost', 'How damaged property is valued Replacement cost'],
    ],
  },
  {
    name: 'clean schedule + ordinary conditions page',
    pages: [
      `Spoilage $50,000
Contents $180,000
Equipment breakdown Included
Cyber incident $50,000
Property deductible $1,000
Medical expenses $5,000
Employee dishonesty $25,000
Water backup $25,000
General aggregate $2,000,000
Liability, each occurrence $1,000,000
Business income 12 months
Business income waiting period 72 hours
How damaged property is valued Replacement cost`,
      `We will not pay for spoilage caused by a deliberate power cut.
Contents left outdoors are not covered against theft.
Equipment breakdown does not include wear and tear.
A cyber incident caused by war is excluded.
The deductible does not apply to fire department service charge.
We will not pay medical expenses for an employee.
Employee dishonesty does not apply to a partner.
Water backup caused by flood is not covered.
The general aggregate applies separately to each location.
Business income does not include bank interest.
No waiting period applies to extra expense.
Actual cash value means replacement cost less depreciation.
If you carry $500,000 umbrella each occurrence limits apply separately.`,
    ],
    right: [
      ['spoilage', '50000', 'Spoilage $50,000'],
      ['contents', '180000', 'Contents $180,000'],
      ['equipment_breakdown', 'included', 'Equipment breakdown Included'],
      ['cyber', '50000', 'Cyber incident $50,000'],
      ['property_deductible', '1000', 'Property deductible $1,000'],
      ['medical_expenses', '5000', 'Medical expenses $5,000'],
      ['employee_dishonesty', '25000', 'Employee dishonesty $25,000'],
      ['water_backup', '25000', 'Water backup $25,000'],
      ['general_aggregate', '2000000', 'General aggregate $2,000,000'],
      ['each_occurrence', '1000000', 'Liability, each occurrence $1,000,000'],
      ['business_income', '12', 'Business income 12 months'],
      ['business_income_waiting_period', '72', 'Business income waiting period 72 hours'],
      ['valuation', 'replacement_cost', 'How damaged property is valued Replacement cost'],
    ],
  },
  {
    name: 'per line deductible & combined rows',
    pages: [
      `Each Occurrence $1,000,000 General Aggregate $2,000,000
Medical expenses: $5,000 per person / $25,000 per accident
Spoilage $50,000 Deductible $500
Water backup $25,000 Deductible $500
Employee Dishonesty $25,000 per loss, $500 deductible`,
    ],
    right: [
      ['spoilage', '50000', 'Spoilage $50,000'],
      ['spoilage_deductible', '500', 'Spoilage $50,000 Deductible $500'],
      ['water_backup', '25000', 'Water backup $25,000'],
      ['general_aggregate', '2000000', 'General Aggregate $2,000,000'],
      ['each_occurrence', '1000000', 'Each Occurrence $1,000,000'],
      ['medical_expenses', '5000', 'Medical expenses: $5,000 per person / $25,000 per accident'],
      ['employee_dishonesty', '25000', 'Employee Dishonesty $25,000 per loss, $500 deductible'],
    ],
  },
  {
    name: 'spelling variants',
    pages: [
      `Sewer Back Up $25,000
Food Contamination and Spoilage $50,000
BPP $180,000
Non-Owned & Hired Automobile Liability $1,000,000
Data Compromise $50,000
Loss of Business Income 12 mos.
Products - Completed Operations Aggregate $2MM
Property Off Premises $10,000
Fire Damage Legal $100,000
Med Exp (any one person) $5,000
Occurrence Limit $1,000,000
General Aggregate $ 2,000,000
Equipment Breakdown: Yes`,
    ],
    right: [
      ['water_backup', '25000', 'Sewer Back Up $25,000'],
      ['spoilage', '50000', 'Food Contamination and Spoilage $50,000'],
      ['contents', '180000', 'BPP $180,000'],
      ['hired_non_owned_auto', '1000000', 'Non-Owned & Hired Automobile Liability $1,000,000'],
      ['cyber', '50000', 'Data Compromise $50,000'],
      ['business_income', '12', 'Loss of Business Income 12 mos.'],
      ['products_aggregate', '2000000', 'Products - Completed Operations Aggregate $2MM'],
      ['off_premises_property', '10000', 'Property Off Premises $10,000'],
      ['damage_to_rented_premises', '100000', 'Fire Damage Legal $100,000'],
      ['medical_expenses', '5000', 'Med Exp (any one person) $5,000'],
      ['each_occurrence', '1000000', 'Occurrence Limit $1,000,000'],
      ['general_aggregate', '2000000', 'General Aggregate $ 2,000,000'],
      ['equipment_breakdown', 'included', 'Equipment Breakdown: Yes'],
    ],
  },
  {
    name: 'A. ISO-style declarations',
    pages: [
      `BUSINESSOWNERS POLICY DECLARATIONS
Policy Number: BOP 4471902 03
Named Insured: Juniper Street Bakery LLC
Policy Period: 01/01/2026 to 01/01/2027 12:01 A.M. Standard Time
SECTION I - PROPERTY
Premises 001 Building 001 412 Juniper Street, Portland, OR 97205
Coverage Limit of Insurance
Building Not Covered
Business Personal Property $180,000
Valuation: Replacement Cost
Deductible: $1,000 per occurrence
Windstorm or Hail Deductible: $2,500
Business Income and Extra Expense Actual Loss Sustained - 12 consecutive months
Business Income Waiting Period 72 hours
OPTIONAL COVERAGES
Equipment Breakdown Protection Coverage Included
Spoilage Coverage - Perishable Stock $50,000 Deductible $500
Water Back-up and Sump Overflow $25,000
Employee Dishonesty $25,000
Outdoor Signs $5,000
Personal Property Off-premises $10,000
SECTION II - LIABILITY
Liability and Medical Expenses Limit $1,000,000 per occurrence
Medical Expenses $5,000 per person
Damage To Premises Rented To You $100,000 any one premises
Products/Completed Operations Aggregate $2,000,000
General Aggregate (Other than Products/Completed Operations) $2,000,000
Hired Auto and Non-owned Auto Liability $1,000,000
FORMS AND ENDORSEMENTS
BP 00 03 07 13 Businessowners Coverage Form
BP 04 53 Water Back-up and Sump Overflow
BP 15 05 Cyber Incident Exclusion`,
    ],
    wrong: [
      ['each_occurrence', '1000', 'Deductible: $1,000 per occurrence'],
      ['each_occurrence', '1000', '$1,000 per occurrence'],
      [
        'medical_expenses',
        '1000000',
        'Liability and Medical Expenses Limit $1,000,000 per occurrence',
      ],
      ['contents', '10000', 'Personal Property Off-premises $10,000'],
      ['property_deductible', '2500', 'Windstorm or Hail Deductible: $2,500'],
      ['property_deductible', '500', 'Deductible $500'],
    ],
    right: [
      [
        'each_occurrence',
        '1000000',
        'Liability and Medical Expenses Limit $1,000,000 per occurrence',
      ],
      ['each_occurrence', '1000000', '$1,000,000 per occurrence'],
      ['medical_expenses', '5000', 'Medical Expenses $5,000 per person'],
      [
        'general_aggregate',
        '2000000',
        'General Aggregate (Other than Products/Completed Operations) $2,000,000',
      ],
      ['products_aggregate', '2000000', 'Products/Completed Operations Aggregate $2,000,000'],
      ['damage_to_rented_premises', '100000', 'Damage To Premises Rented To You $100,000'],
      ['hired_non_owned_auto', '1000000', 'Hired Auto and Non-owned Auto Liability $1,000,000'],
      ['contents', '180000', 'Business Personal Property $180,000'],
      ['valuation', 'replacement_cost', 'Valuation: Replacement Cost'],
      ['property_deductible', '1000', 'Deductible: $1,000 per occurrence'],
      ['off_premises_property', '10000', 'Personal Property Off-premises $10,000'],
      [
        'business_income',
        '12',
        'Business Income and Extra Expense Actual Loss Sustained - 12 consecutive months',
      ],
      ['business_income_waiting_period', '72', 'Business Income Waiting Period 72 hours'],
      ['spoilage', '50000', 'Spoilage Coverage - Perishable Stock $50,000'],
      [
        'spoilage_deductible',
        '500',
        'Spoilage Coverage - Perishable Stock $50,000 Deductible $500',
      ],
      ['equipment_breakdown', 'included', 'Equipment Breakdown Protection Coverage Included'],
      ['water_backup', '25000', 'Water Back-up and Sump Overflow $25,000'],
      ['employee_dishonesty', '25000', 'Employee Dishonesty $25,000'],
      ['cyber', null, 'BP 15 05 Cyber Incident Exclusion'],
    ],
  },
  {
    name: 'B. Table extracted column by column',
    pages: [
      `Coverage
Spoilage
Water Backup
Cyber Liability
Employee Dishonesty
Limit
$50,000
$25,000
$100,000
$10,000`,
    ],
    wrong: [['employee_dishonesty', '50000', 'Employee Dishonesty Limit $50,000']],
    right: [
      ['spoilage', '50000', 'Spoilage'],
      ['employee_dishonesty', '10000', 'Employee Dishonesty'],
    ],
  },
  {
    name: 'B2. Two-row column-ordered table, no header',
    pages: [
      `Spoilage
Water Backup
$50,000
$25,000`,
    ],
    wrong: [['water_backup', '50000', 'Water Backup $50,000']],
    right: [
      ['water_backup', '25000', 'Water Backup $50,000 $25,000'],
      ['spoilage', '50000', 'Spoilage Water Backup $50,000'],
    ],
  },
  {
    name: 'C. Value above its caption',
    pages: [
      `Your coverage at a glance
$1,000,000
Each Occurrence
$2,000,000
General Aggregate
$5,000
Medical Expenses
$100,000
Damage to Premises Rented to You`,
    ],
    wrong: [
      ['general_aggregate', '5000', 'General Aggregate $5,000'],
      ['each_occurrence', '2000000', 'Each Occurrence $2,000,000'],
      ['medical_expenses', '100000', 'Medical Expenses $100,000'],
    ],
    right: [
      ['general_aggregate', '2000000', '$2,000,000 General Aggregate'],
      ['each_occurrence', '1000000', '$1,000,000 Each Occurrence'],
      ['medical_expenses', '5000', '$5,000 Medical Expenses'],
    ],
  },
  {
    name: 'D. Premium per coverage',
    pages: [
      `SCHEDULE OF COVERAGES
Spoilage Coverage: limit and deductible as shown in endorsement BP 04 15
Cyber Liability Coverage: see form CY 00 01
PREMIUM SUMMARY
Spoilage $145
Cyber Liability $210
Equipment Breakdown $112
Total Annual Premium $3,476`,
    ],
    wrong: [
      ['spoilage', '145', 'Spoilage $145'],
      ['cyber', '210', 'Cyber Liability $210'],
    ],
  },
  {
    name: 'E. Form boilerplate, cover not purchased',
    pages: [
      `DECLARATIONS
Business Personal Property $180,000
Optional coverages apply only if shown as applicable below.
Employee Dishonesty $25,000`,
      `BUSINESSOWNERS COVERAGE FORM
G. Optional Coverages
If shown as applicable in the Declarations, the following Optional Coverages also apply.
4. Equipment Breakdown Protection Coverage
a. We will pay for direct loss of or damage to Covered Property caused by or resulting from a mechanical breakdown or electrical failure to pressure, mechanical or electrical machinery and equipment.
5. Spoilage
The most we will pay for loss of perishable stock is $10,000 unless a higher limit is shown in the Declarations.`,
    ],
    wrong: [
      [
        'equipment_breakdown',
        'included',
        'Equipment Breakdown Protection Coverage a. We will pay for direct loss of or damage to Covered Property',
        2,
      ],
      [
        'equipment_breakdown',
        'included',
        'We will pay for direct loss of or damage to Covered Property caused by or resulting from a mechanical breakdown',
        2,
      ],
      ['spoilage', '10000', 'The most we will pay for loss of perishable stock is $10,000', 2],
    ],
  },
];
