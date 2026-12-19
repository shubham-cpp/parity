import type { ItemId } from '@parity/coverage';

interface Wording {
  /** Names that can mean nothing else. Regular expressions, like `any`. */
  name: string;
  /** Whatever could be about the item, also in a sentence. Too much here costs a look, not an error. */
  any: string;
  /** Words that may stand next to the name and the value without changing what they mean. */
  neutral?: string;
}

/**
 * The words for each item. Order matters: text that belongs to one name is not used for a later one,
 * so the aggregate "other than products/completed operations" is not the products aggregate.
 */
export const wordings: Readonly<Record<ItemId, Wording>> = {
  each_occurrence: {
    name: 'liability and medical expenses(?: limit)?|liability,? each occurrence|(?:each|per|any one) occurrence',
    any: 'occurrence',
    neutral: 'liability each per any one occurrence',
  },
  general_aggregate: {
    name: '(?:general aggregate(?: limit)? \\()?other than products(?: and |[-/ ]+)completed operations(?: aggregate|\\))?|general aggregate',
    any: 'aggregate',
    neutral: 'policy year',
  },
  products_aggregate: {
    name: 'products(?:,? and |[-/ ]+)completed operations(?: aggregate)?',
    any: 'products|completed operations',
    neutral: 'policy year',
  },
  damage_to_rented_premises: {
    name: 'damage to (?:rented premises|premises (?:you rent|rented to you))|fire (?:damage )?legal(?: liability)?',
    any: 'rent|fire (?:damage )?legal',
    neutral: 'any one premises',
  },
  medical_expenses: {
    name: 'medical (?:expenses?|payments)',
    any: 'medical|med exp',
    neutral: 'each any one person',
  },
  hired_non_owned_auto: {
    name: 'hired (?:autos? )?(?:and|&) non-?owned auto(?:mobile)?s?|non-?owned (?:autos? )?(?:and|&) hired auto(?:mobile)?s?',
    any: 'hired|non-?owned',
    neutral: 'liability each accident',
  },
  off_premises_property: {
    name: '(?:(?:business )?personal )?property (?:away from|off)[ -](?:your |the )?premises',
    any: 'off[- ]premises|away from|in transit',
  },
  contents: {
    name: 'bpp \\(business personal property\\)|business personal property|contents|bpp',
    any: 'contents|personal property|bpp',
  },
  spoilage_deductible: {
    name: 'spoilage deductible|deductible for spoilage|for spoilage the deductible',
    any: 'deductible',
    neutral: 'you first each claim occurrence',
  },
  property_deductible: {
    name: 'property deductible',
    any: 'deductible',
    neutral: 'you first each claim occurrence',
  },
  business_income_waiting_period: {
    name: 'business income waiting period|waiting period for business income',
    any: 'wait',
  },
  business_income: {
    name: '(?:loss of )?business income(?: and extra expense)?|business interruption',
    any: 'income|interruption',
    neutral: 'paid',
  },
  valuation: {
    name: '(?:how )?damaged property is valued|valuation',
    any: 'replacement|cash value|valued|valuation',
    neutral: 'at',
  },
  spoilage: { name: 'spoilage(?: of perishable stock)?', any: 'spoil|perishable' },
  equipment_breakdown: { name: 'equipment breakdown(?: protection)?', any: 'breakdown' },
  water_backup: {
    name: '(?:water|sewer) back[- ]?up(?: and sump overflow| (?:of|through) sewers (?:and|or) drains)?',
    any: 'back[- ]?up|backs up|sewer|drain|sump',
  },
  employee_dishonesty: { name: 'employee (?:dishonesty|theft)', any: 'dishonest|theft' },
  cyber: {
    name: 'cyber(?: (?:incident|liability))?',
    any: 'cyber|breach|hack|data compromise',
    neutral: 'annual aggregate',
  },
};

/** Whole words only, so "contents" is not found in "malcontents". */
export const pattern = (source: string, flags = '') =>
  new RegExp(`(?<!\\w)(?:${source})(?!\\w)`, `i${flags}`);

/** Plain punctuation does not count. A mark such as "*" or "[ ]" does: it may point to a footnote. */
export const onlyWords = (text: string, allowed: ReadonlySet<string>) =>
  text
    .replace(/^\d{1,2}\. /, '') // the number of a clause
    .split(/[\s.,:()/-]+/)
    .filter(Boolean)
    .every((word) => allowed.has(word.toLowerCase()));

const words = (text: string) => new Set(text.split(' '));

/** Allowed beside every item. A word such as "premium", "not" or "only" is left out on purpose. */
export const neutral = words(
  'a an are cover coverage covered covers for in insurance is limit limits of pay per the to up we will',
);

export const beforeName = new Set([...neutral, ...words('do more no not than')]);

/** A heading made of these words says nothing more about the lines below it. */
export const plainHeading = words(
  'and business businessowners cover coverage coverages declarations i ii iii insurance liability limit limits of optional part policy property schedule section the your',
);

/** "Not covered" in so many words. */
export const exclusion =
  /\b(?:not (?:covered|included|insured|provided|purchased)|excluded|none|we do not (?:cover|insure))\b/i;
export const inclusion = /\b(?:included|covered)\b/i;
/** Covers we do not compare, and short names. They often stand between the items we do compare. */
export const otherCover =
  /\b(?:building|outdoor signs?|money and securities|waiting period|(?:glass |wind(?:storm)? (?:and|or) hail )?deductible)\b/i;
/** Anything that may mean "covered" or "not covered": enough to show, never enough to accept. */
export const anyInclusion = /\b(?:included|covered|insured|provided|yes)\b/i;
export const anyExclusion =
  /\b(?:no|not|none|never|cannot|without|exclu\w+|declined|deleted|removed)\b|n't\b/i;
