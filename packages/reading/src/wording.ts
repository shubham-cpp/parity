import type { ItemId } from '@parity/coverage';

interface Wording {
  /** Names that can mean nothing else. Regular expressions, like `any`. */
  name: string;
  /** Whatever could be about the item, also in a sentence. Too much here costs a note. */
  any: string;
}

/**
 * The words for each item. Order matters: text that belongs to one name is not used for a later one,
 * so the aggregate "other than products/completed operations" is not the products aggregate.
 */
export const wordings: Readonly<Record<ItemId, Wording>> = {
  each_occurrence: {
    name: 'liability and medical expenses(?: limit)?|liability,? each occurrence|(?:each|per|any one) occurrence',
    any: 'occurrence',
  },
  general_aggregate: {
    name: '(?:general aggregate(?: limit)? \\()?other than products(?: and |[-/ ]+)completed operations(?: aggregate|\\))?|general aggregate',
    any: 'aggregate',
  },
  products_aggregate: {
    name: 'products(?:,? and |[-/ ]+)completed operations(?: aggregate)?',
    any: 'products|completed operations',
  },
  damage_to_rented_premises: {
    name: 'damage to (?:rented premises|premises (?:you rent|rented to you))|fire (?:damage )?legal(?: liability)?',
    any: 'rent|fire (?:damage )?legal',
  },
  medical_expenses: {
    name: 'medical (?:expenses?|payments)',
    any: 'medical|med exp',
  },
  hired_non_owned_auto: {
    name: 'hired (?:autos? )?(?:and|&) non-?owned auto(?:mobile)?s?|non-?owned (?:autos? )?(?:and|&) hired auto(?:mobile)?s?',
    any: 'hired|non-?owned',
  },
  off_premises_property: {
    name: '(?:(?:business )?personal )?property (?:away from|off)[ -](?:your |the )?premises',
    any: 'off[- ]?premises|away from|in transit',
  },
  contents: {
    name: 'bpp \\(business personal property\\)|business personal property|contents|bpp',
    any: 'contents|personal property|bpp',
  },
  spoilage_deductible: {
    name: 'spoilage deductible|deductible for spoilage|for spoilage the deductible',
    any: 'deductible',
  },
  property_deductible: {
    name: 'property deductible',
    any: 'deductible',
  },
  business_income_waiting_period: {
    name: 'business income waiting period|waiting period for business income',
    any: 'wait',
  },
  business_income: {
    name: '(?:loss of )?business income(?: and extra expense)?|business interruption',
    any: 'income|interruption',
  },
  valuation: {
    name: '(?:how )?damaged property is valued|valuation',
    any: 'replacement|cash value|valued|valuation',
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
  },
};

/** Whole words only, so "contents" is not found in "malcontents". */
export const pattern = (source: string, flags = '') =>
  new RegExp(`(?<!\\w)(?:${source})(?!\\w)`, `i${flags}`);

/** Covers we do not compare, and short names. A quote about one of them is not about our item. */
export const otherCover =
  /\b(?:building|outdoor signs?|money and securities|waiting period|deductible)\b/i;

/** "Covered" and "not covered" in any words. Only for finding them: the agent reads what they mean. */
export const inclusion = /\b(?:included|covered|insured|provided|yes)\b/i;
export const exclusion =
  /\b(?:not (?:covered|included|insured|provided|purchased)|no longer|no|not|none|never|cannot|without|exclu\w+|declined)\b|n't\b/i;

/** Words of an endorsement that changes or removes something. */
export const change =
  /\b(?:amend\w*|cancel\w*|change[ds]?|delet\w*|increased?|instead|no longer|now|reduc\w*|remov\w*|replaced|void)\b/i;

/** Words that are not worth a note when nothing else is left in the line. */
export const filler =
  /^(?:(?:after|an?|are|at|cover(?:age|ed|s)?|first|for|in|insurance|is|limits?|of|pay|per|starts|the|to|up|we|will|you)[\s.,:]*)+$/i;

/** Words that make the rest of a sentence worth reading: a condition, or a cover that is not in force. */
export const condition =
  /\b(?:but|except|excess|expire[ds]?|if|last|listed|only|optional|previous\w*|prior|provided that|renewal|subject|unless|until|when|while)\b/i;
