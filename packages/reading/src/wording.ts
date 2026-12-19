import type { ItemId } from '@parity/coverage';

/**
 * The words that name each item in a policy. Order matters: a longer name is taken out of the text
 * before a shorter one is looked for, so "spoilage deductible" does not also count as "spoilage".
 * A gap inside a name never crosses a full stop or a number, which is where the next row starts.
 */
const gap = '[^.$\\d]{0,40}?';
const spoilage = '(?:spoilage|spoiled stock|perishable (?:stock|goods))';
const businessIncome = '(?:business (?:income|interruption)|loss of income)';

const names: readonly [ItemId, string][] = [
  ['spoilage_deductible', `${spoilage}${gap}deductible|deductible${gap}${spoilage}`],
  [
    'business_income_waiting_period',
    `${businessIncome}${gap}waiting period|waiting period${gap}${businessIncome}|waiting period`,
  ],
  ['property_deductible', '(?:property )?deductible'],
  [
    'damage_to_rented_premises',
    'damage to (?:rented premises|premises (?:you rent|rented to you))|fire legal liability',
  ],
  ['medical_expenses', 'medical (?:expenses?|payments)'],
  // The usual wording is "General aggregate (other than products and completed operations)".
  ['general_aggregate', 'general aggregate(?: limit)?(?: \\((?:other than|except)[^)]*\\))?'],
  [
    'products_aggregate',
    'products(?:,? and | ?[-/] ?)completed operations(?: aggregate)?|products aggregate',
  ],
  ['hired_non_owned_auto', 'hired (?:and|&|or) non-?owned autos?|hired autos?|non-?owned autos?'],
  [
    'off_premises_property',
    '(?:business personal )?property (?:away from|off) (?:your |the )?premises|off-premises property|property in transit',
  ],
  ['contents', 'business personal property|contents'],
  ['equipment_breakdown', 'equipment breakdown|mechanical breakdown'],
  ['water_backup', 'water back-?up|(?:sewers?|drains?) back-?up|back-?up of (?:sewers?|drains?)'],
  ['employee_dishonesty', 'employee (?:dishonesty|theft)'],
  ['cyber', 'cyber(?: incident| liability)?|data breach'],
  ['valuation', 'replacement cost|actual cash value|valuation|valued'],
  ['business_income', businessIncome],
  ['spoilage', spoilage],
  ['each_occurrence', '(?:each|per|any one) occurrence'],
];

export interface Mention {
  itemId: ItemId;
  start: number;
  end: number;
}

export function findMentions(text: string): Mention[] {
  let rest = text;
  return names.flatMap(([itemId, pattern]) => {
    const found: Mention[] = [];
    rest = rest.replace(
      new RegExp(`(?<!\\w)(?:${pattern})(?!\\w)`, 'gi'),
      (match, start: number) => {
        found.push({ itemId, start, end: start + match.length });
        return ' '.repeat(match.length); // same length, so later positions still fit
      },
    );
    return found;
  });
}

/** Words that say a cover is left out. Anything vaguer, such as "not applicable", does not count. */
export const exclusion =
  /\b(?:not (?:covered|included|provided|insured|purchased)|no (?:cover|coverage|insurance)|excluded|declined|deleted|none|(?:does|do|will) not (?:cover|insure|include|apply|pay))\b/i;

export const inclusion = /\b(?:included|covered|provided)\b/i;
