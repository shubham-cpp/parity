export type Unit = 'money' | 'months' | 'hours';

export interface Amount {
  unit: Unit;
  /** Cents, months or hours. */
  value: number;
  start: number;
  end: number;
}

// The last part refuses a number that goes on, so "$50" is never read out of "$50,000".
const money =
  /\$ ?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?![\d,.]*\d)(?: ?(million|thousand|mm?|k)\b)?/gi;
const scale: Partial<Record<string, number>> = {
  million: 1_000_000,
  m: 1_000_000,
  mm: 1_000_000,
  thousand: 1_000,
  k: 1_000,
};

const numberWords = 'zero one two three four five six seven eight nine ten eleven twelve'.split(
  ' ',
);
// "12 months", "twelve (12) consecutive months", "72-hour". Not "3 business days", which is no fixed time.
const period = new RegExp(
  `(?<![\\d.,$])\\b(\\d+|${numberWords.join('|')})\\)?[ -]?(?:(?:consecutive|calendar|full) )?(year|month|mo|day|hour)s?\\b`,
  'gi',
);
const periods: Partial<Record<string, { unit: Unit; size: number }>> = {
  year: { unit: 'months', size: 12 },
  month: { unit: 'months', size: 1 },
  mo: { unit: 'months', size: 1 },
  day: { unit: 'hours', size: 24 },
  hour: { unit: 'hours', size: 1 },
};

/** Every amount with its unit. A number without one is not an amount. */
export function findAmounts(text: string): Amount[] {
  const amounts: Amount[] = [];
  for (const match of text.matchAll(money)) {
    const [whole, digits = '', decimals = '', suffix = ''] = match;
    if (decimals.length > 3 && !suffix) continue; // "$50.000" is not fifty dollars
    const dollars =
      Number(digits.replaceAll(',', '') + decimals) * (scale[suffix.toLowerCase()] ?? 1);
    amounts.push({
      unit: 'money',
      value: Math.round(dollars * 100),
      start: match.index,
      end: match.index + whole.length,
    });
  }
  for (const match of text.matchAll(period)) {
    const [whole, count = '', name = ''] = match;
    const kind = periods[name.toLowerCase()];
    const word = numberWords.indexOf(count.toLowerCase());
    if (!kind) continue;
    amounts.push({
      unit: kind.unit,
      value: (word === -1 ? Number(count) : word) * kind.size,
      start: match.index,
      end: match.index + whole.length,
    });
  }
  return amounts;
}
