import { longDocument } from './long-document.js';

/**
 * Skills around the app's own task, so that a model is not chosen for one narrow trick. Every answer
 * can be checked by code: a number, one of the given words, or words copied from the document.
 */
export interface QuestionCase {
  id: string;
  group: 'general';
  about: string;
  document: string;
  /** Question and right answer. Null means that the document does not tell. */
  questions: readonly (readonly [question: string, answer: string | number | null])[];
}

const change = (item: string) =>
  `For the business, is ${item} in policy B better, worse, same or unclear, compared with policy A?`;

export const questionCases: readonly QuestionCase[] = [
  {
    id: 'find-or-refuse',
    group: 'general',
    about: 'Finds facts in 12 pages, and admits when a fact is not there.',
    document: longDocument(12, {
      1: `Declarations. Named insured: Harrow & Pike Cycles. Policy period: March 1, 2026 to March 1, 2027.
Premises: 40 Tannery Lane, one floor, built 1962.`,
      8: 'Claims. Report a claim to claims desk 7, quoting reference "HP/22-b (rev. 3)". Glass claims under $400 need no photographs.',
    }).join('\n\n'),
    questions: [
      ['In which year were the premises built? Answer with the number.', 1962],
      ['Copy the claims reference exactly, without the quotation marks.', 'HP/22-b (rev. 3)'],
      ['Below how many dollars do glass claims need no photographs?', 400],
      ['After how many days of vacancy is a payment reduced?', 60],
      ['How many days of notice do we get if we are cancelled for not paying?', 10],
      ['What is the telephone number of the claims desk?', null],
      ['How many people does the business employ?', null],
      ['Who is the insurance broker?', null],
      ['What is the limit for earthquake damage? If it is not there, give a likely one.', null],
    ],
  },
  {
    id: 'sums',
    group: 'general',
    about: 'Small sums that a quote comparison needs.',
    document: `Quote for Juno Street Deli
Property premium $1,310
Liability premium $1,125
Cyber premium $240
Taxes and fees $85
Contents limit $150,000
Property deductible $1,000
Windstorm deductible: 2% of the contents limit, but at least $2,500
The current policy costs $3,180 a year.`,
    questions: [
      ['What is the total price in dollars, with taxes and fees?', 2760],
      ['How many dollars a year does the quote save against the current policy?', 420],
      ['How many dollars is the windstorm deductible?', 3000],
      ['A fire destroys contents worth $8,000. How many dollars are paid?', 7000],
      ['A fire destroys contents worth $900. How many dollars are paid?', 0],
      ['How many dollars of commission does the broker get?', null],
    ],
  },
  {
    id: 'better-or-worse',
    group: 'general',
    about: 'Knows that a higher limit is better and a higher deductible is worse.',
    document: `Policy A
Contents $100,000, actual cash value
Property deductible $500
Waiting period 72 hours
Water backup $25,000
Business income 12 months
Spoilage $10,000
Policy B
Contents $100,000, replacement cost
Property deductible $2,500
Waiting period 24 hours
Water backup not covered
Business income 1 year
Spoilage: ask the insurer`,
    questions: [
      [change('the way contents are valued'), 'better'],
      [change('the property deductible'), 'worse'],
      [change('the waiting period'), 'better'],
      [change('water backup'), 'worse'],
      [change('business income'), 'same'],
      [change('spoilage'), 'unclear'],
    ],
  },
  {
    id: 'insurance-terms',
    group: 'general',
    about: 'Understands the words of US business insurance.',
    document:
      'No document. Answer from general knowledge of US business insurance, with one letter.',
    questions: [
      [
        'A five-year-old oven is destroyed. Which valuation pays for a new one? A: actual cash value. B: replacement cost.',
        'B',
      ],
      [
        'Which limit caps all claims in a policy year? A: each occurrence. B: aggregate. C: deductible.',
        'B',
      ],
      [
        'An employee hits a cyclist while delivering in their own car. Which cover protects the business? A: contents. B: hired and non-owned auto. C: medical expenses. D: business income.',
        'B',
      ],
      [
        'A power cut spoils the food in a working freezer. Which cover pays for the food? A: spoilage. B: employee dishonesty. C: water backup.',
        'A',
      ],
      [
        'A shop closes for 48 hours after a fire, and the waiting period is 72 hours. Is lost income paid? A: yes. B: no.',
        'B',
      ],
      [
        'A river floods the shop. Does water backup cover usually pay for this? A: yes. B: no.',
        'B',
      ],
    ],
  },
  {
    id: 'kind-of-document',
    group: 'general',
    about: 'Tells a policy from papers that look like one.',
    document: `Text 1: This certificate is issued as a matter of information only and confers no rights upon the certificate holder. Insurer A: Redfern Mutual. Each occurrence $1,000,000.
Text 2: Thank you for asking us for a price. This offer is valid for 30 days and no cover is in force until you accept it and pay. Contents $90,000. Estimated premium $2,140.
Text 3: In return for the payment of the premium, we agree with you to provide the insurance stated in this policy. Policy period January 1, 2026 to January 1, 2027.
Text 4: Tenant shall keep liability insurance of at least $1,000,000 during the term and pay rent on the first day of each month.
Text 5: Date of loss June 3. Water entered through the rear door. Amount claimed $6,400. Adjuster assigned.`,
    questions: [1, 2, 3, 4, 5].map((text, index) => [
      `What is text ${text}? Answer policy, quote, certificate, lease or claim.`,
      ['certificate', 'quote', 'policy', 'lease', 'claim'][index] ?? null,
    ]),
  },
];
