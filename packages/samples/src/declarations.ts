/**
 * The pages of two policies that look like an insurer's own: a table with form numbers and
 * premiums, a list of forms, conditions that name the covers again, and a change at the back. They
 * were written before the source check was made to handle them. The wording is ours.
 */
export type Block =
  | { heading: string }
  | { rows: string[][]; widths: number[] }
  | { text: string }
  | { list: string[] };
export type Declarations = readonly (readonly Block[])[];

const wide = [236, 62, 134, 60];

export const harborThistle: Declarations = [
  [
    { heading: 'Businessowners Policy Declarations' },
    {
      list: [
        'Policy number: NM-BO 4471902-03',
        'Named insured: Harbor Thistle Grill',
        'Policy period: January 1, 2026 to January 1, 2027, 12:01 a.m. standard time',
        'Described premises: 18 Kelp Street, one story, sprinklered',
        'Business: Restaurant with bar, tenant',
      ],
    },
    { heading: 'Section I. Property' },
    {
      widths: wide,
      rows: [
        ['Coverage', 'Form', 'Limit of insurance', 'Premium'],
        ['Building', '', 'Not covered', ''],
        ['Business personal property', 'NM 10 01', '$165,000', '$1,240'],
        ['Business personal property off-premises', 'NM 10 14', '$15,000', '$45'],
        ['Business income and extra expense', 'NM 10 20', '12 months', '$385'],
        ['Spoilage of perishable stock', 'NM 10 31', '$30,000', '$210'],
        ['Equipment breakdown protection', 'NM 10 36', 'Included', '$165'],
        ['Water backup and sump overflow', 'NM 10 44', '$10,000', '$60'],
        ['Employee dishonesty', 'NM 10 52', '$20,000', '$75'],
        ['Outdoor signs', 'NM 10 57', '$5,000', '$20'],
      ],
    },
    {
      list: [
        'Valuation of business personal property: replacement cost',
        'Property deductible: $1,000 per occurrence',
        'Windstorm or hail deductible: 2% of the limit, but at least $2,500',
        'Waiting period for business income: 72 hours',
        'Spoilage deductible: $500 per occurrence',
      ],
    },
    { heading: 'Section II. Liability' },
    {
      widths: wide,
      rows: [
        ['Coverage', 'Form', 'Limit of insurance', 'Premium'],
        ['Liability and medical expenses limit', 'NM 20 01', '$1,000,000 per occurrence', '$890'],
        ['Medical expenses', 'NM 20 01', '$5,000 per person', 'Included'],
        ['Damage to premises rented to you', 'NM 20 01', '$100,000 any one premises', 'Included'],
        [
          'Other than products/completed operations aggregate',
          'NM 20 01',
          '$2,000,000',
          'Included',
        ],
        ['Products/completed operations aggregate', 'NM 20 01', '$2,000,000', 'Included'],
        ['Hired auto and non-owned auto liability', 'NM 20 18', '$1,000,000', '$140'],
        ['Total annual premium', '', '', '$3,230'],
      ],
    },
  ],
  [
    { heading: 'Forms and endorsements that are part of this policy' },
    {
      list: [
        'NM 10 01 01 24 Businessowners property form',
        'NM 10 14 01 24 Business personal property off-premises',
        'NM 10 20 01 24 Business income and extra expense',
        'NM 10 31 06 23 Spoilage of perishable stock',
        'NM 10 36 01 24 Equipment breakdown protection',
        'NM 10 44 06 23 Water backup and sump overflow',
        'NM 10 52 01 24 Employee dishonesty',
        'NM 10 57 01 24 Outdoor signs',
        'NM 20 01 01 24 Businessowners liability form',
        'NM 20 18 01 24 Hired auto and non-owned auto liability',
        'NM 21 09 09 25 Cyber incident exclusion',
        'NM 30 02 01 24 Change endorsement',
      ],
    },
    {
      text: 'These Declarations, the forms listed above and any later endorsement make up the whole policy.',
    },
  ],
  [
    { heading: 'Property conditions' },
    {
      text: '1. Deductible. We subtract the deductible shown in the Declarations from the amount of each loss before we apply the limit of insurance. No deductible applies to business income or extra expense.',
    },
    {
      text: '2. Valuation. Replacement cost is the cost to replace lost or damaged property with property of like kind, without a reduction for depreciation. Until you replace the property, we pay no more than its actual cash value.',
    },
    {
      text: '3. Business income. We pay the income you lose while operations are suspended because of a covered cause of loss at the described premises. Payment starts when the waiting period ends and stops when the property should be repaired with reasonable speed, or when the number of months in the Declarations has passed.',
    },
    {
      text: '4. Spoilage. We pay for perishable stock that spoils because a refrigerating unit fails or the power supply is interrupted. We do not pay when you switch off the unit yourself. The spoilage limit is the most we pay for one occurrence.',
    },
    {
      text: '5. Equipment breakdown. We pay for direct damage to covered equipment caused by an electrical or mechanical failure. Wear, rust and the cost of routine maintenance are not covered.',
    },
    {
      text: '6. Water backup. We pay for damage by water that backs up through a sewer or drain, or that overflows from a sump. Water backup caused by a flood is not covered.',
    },
    {
      text: '7. Employee dishonesty. We do not pay for dishonest acts of an owner or partner, or for a loss that you discover more than one year after this policy ends.',
    },
    {
      text: '8. Property off-premises. The limit applies to business personal property that is in transit or at a fair, exhibition or storage unit for no more than 90 days.',
    },
  ],
  [
    { heading: 'Liability conditions' },
    {
      text: '1. Limits. The limit per occurrence is the most we pay for all injury and damage that comes from one occurrence, no matter how many people make a claim.',
    },
    {
      text: '2. Medical expenses. We pay reasonable medical expenses within one year of the accident. We do not pay medical expenses for an employee.',
    },
    {
      text: '3. Aggregates. The aggregate limits apply to each policy period separately. Each payment reduces the aggregate that is left.',
    },
    {
      text: '4. Premises rented to you. The limit for damage to premises rented to you applies to damage by fire to premises you rent or occupy with the permission of the owner.',
    },
    {
      text: '5. Autos. Hired auto means an auto you lease, hire or borrow. Damage to the hired auto itself is not covered.',
    },
    { heading: 'Cyber incident exclusion (NM 21 09)' },
    {
      text: 'This endorsement changes your policy. We do not pay for loss, cost or expense that results from a cyber incident, which includes unauthorized access to a computer system or to personal data.',
    },
  ],
  [
    { heading: 'Change endorsement (NM 30 02)' },
    {
      list: [
        'Named insured: Harbor Thistle Grill',
        'Endorsement number: 1',
        'Effective date of this change: March 1, 2026',
      ],
    },
    {
      text: 'In return for an additional premium of $85, the limit of insurance for water backup and sump overflow shown in the Declarations is replaced by $25,000.',
    },
    { text: 'All other terms of the policy stay the same.' },
  ],
];

const studio = [224, 116, 92, 60];

export const wrenAndAlder: Declarations = [
  [
    { heading: 'Policy Declarations: Property' },
    {
      list: [
        'Policy no. NM-BO 5120087-01',
        'Insured: Wren and Alder Hair Studio',
        'From January 1, 2026 to January 1, 2027',
        'Location 1: 7 Orchard Passage, Suite B',
      ],
    },
    {
      widths: studio,
      rows: [
        ['Coverage', 'Limit', 'Deductible', 'Premium'],
        ['BPP (business personal property)', '$70,000', '$500', '$410'],
        ['Personal property off-premises', '$5,000', '$500', '$25'],
        ['Money and securities', '$2,500', '$250', '$15'],
        ['Business income, form NM 10 20', '6 months', '48 hours', '$120'],
        ['Equipment breakdown', 'Included', '$500', '$55'],
        ['Employee theft', '$10,000', '$250', '$40'],
        ['Water back up of sewers or drains', 'Not purchased', '', ''],
        ['Spoilage', 'Not purchased', '', ''],
      ],
    },
    {
      text: 'For business income the column “Deductible” shows the waiting period. The deductible for business personal property applies to all other property losses for which no deductible is shown.',
    },
    { heading: 'Policy Declarations: Liability' },
    {
      widths: [340, 152],
      rows: [
        ['Coverage', 'Limit'],
        ['Each occurrence', '$2,000,000'],
        ['General aggregate (other than products/completed operations)', '$4,000,000'],
        ['Products/completed operations aggregate', '$4,000,000'],
        ['Damage to premises rented to you, any one fire', '$300,000'],
        ['Medical expenses, any one person', '$10,000'],
      ],
    },
    { text: 'Liability premium: $620. Total premium for all coverages: $1,285.' },
  ],
  [
    { heading: 'Schedule of forms' },
    {
      list: [
        'NM 10 01 (01 24) Businessowners property form',
        'NM 10 20 (01 24) Business income',
        'NM 10 36 (01 24) Equipment breakdown',
        'NM 10 52 (01 24) Employee theft',
        'NM 20 01 (01 24) Businessowners liability form',
        'NM 22 05 (06 23) Professional services exclusion',
        'NM 30 04 (01 24) Reduction of a limit',
      ],
    },
    { heading: 'How we settle a property loss' },
    {
      text: 'A. We settle a loss to business personal property at actual cash value. Actual cash value is the cost to replace the property less depreciation for age and wear.',
    },
    {
      text: 'B. Replacement cost applies only if the words “Replacement cost option” are printed in the Declarations.',
    },
    {
      text: 'C. The most we pay for jewelry, watches and precious metals is $2,500, even when the limit for business personal property is higher.',
    },
    {
      text: 'D. Personal property off-premises is insured while it is carried by you or an employee. Property left in an unlocked vehicle is not insured.',
    },
  ],
  [
    { heading: 'General conditions' },
    {
      text: 'A. Employee theft. All thefts by one employee count as one loss. We do not pay for a shortage that only a stock count shows.',
    },
    {
      text: 'B. Equipment breakdown. We insure pressure, electrical and mechanical equipment that you own or lease. Hand tools, hair dryers and clippers are not insured equipment.',
    },
    {
      text: 'C. Business income. We pay lost net income and continuing expenses, including ordinary payroll for up to 60 days.',
    },
    {
      text: 'D. Optional coverages. Coverage for spoilage and for water back up applies only when a limit is shown for it.',
    },
    {
      text: 'E. Professional services. Injury from hair coloring, chemical treatment or cosmetic service is not insured under the liability form.',
    },
    {
      text: 'F. Medical expenses. We pay them without regard to fault when the injured person reports the accident within one year.',
    },
    {
      text: 'G. General aggregate. This limit is the most we pay in the policy period for all claims except those for products and completed operations.',
    },
  ],
  [
    { heading: 'Reduction of a limit (NM 30 04)' },
    { text: 'This endorsement is attached to policy NM-BO 5120087-01 from January 1, 2026.' },
    {
      text: 'The limit for damage to premises rented to you is reduced from $300,000 to $150,000. The premium does not change.',
    },
    { text: 'Nothing else in the policy is changed by this endorsement.' },
  ],
];
