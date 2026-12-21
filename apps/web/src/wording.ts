import { dollars } from '@parity/coverage';
import type { Finding, Result } from '@parity/coverage';
import type { StatusTone } from '@parity/ui/plain';

/* Words for the pages of both the agent and the client. Those for items and values are in the package,
   because an offer stores them. */
export { dollars };

/** The kind of mark beside a result. */
export const resultTone: Record<Result, StatusTone> = {
  lost: 'bad',
  reduced: 'less',
  unclear: 'unsure',
  gained: 'good',
  improved: 'good',
  same: 'plain',
  not_applicable: 'plain',
};

/** The same for one item. A deductible or a wait is worse when it goes up. */
export function findingTone({ result, current, quote }: Finding): StatusTone {
  const isHigher =
    current.status === 'stated' &&
    quote.status === 'stated' &&
    typeof current.value === 'number' &&
    typeof quote.value === 'number' &&
    quote.value > current.value;
  return result === 'reduced' && isHigher ? 'more' : resultTone[result];
}

/** The items that can be folded away. */
export function unchangedText(findings: readonly { finding: { result: Result } }[]): string {
  const same = findings.filter(({ finding }) => finding.result === 'same').length;
  const rest = findings.length - same;
  return [
    same > 0 && `${plural(same, 'item')} without a difference`,
    rest > 0 && `${plural(rest, 'item')} that ${rest === 1 ? 'does' : 'do'} not apply`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** A quote's price beside what the client pays now. It does not say that less is better. */
export function differenceText(cents: number): string {
  if (cents === 0) return 'The same price as today';
  return `${dollars(Math.abs(cents))} ${cents < 0 ? 'less' : 'more'} than today`;
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** "A", "A and B" or "A, B, and C". */
export const listOf = (words: readonly string[]) =>
  new Intl.ListFormat('en-US', { type: 'conjunction' }).format(words);

export const dateTime = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

const dayFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

/** A day on the calendar, "2027-03-01", as "March 1, 2027". It is the same day in every time zone. */
export const dayText = (day: string) => dayFormat.format(new Date(day));

export const isWorse = (result: Result) => result === 'lost' || result === 'reduced';

/** The price of an offer, said to the client. */
export function offerPrice({
  premiumCents,
  currentPremiumCents,
}: {
  premiumCents: number;
  currentPremiumCents: number | null;
}): string {
  if (currentPremiumCents === null) return `You would pay ${dollars(premiumCents)} a year`;
  const difference = premiumCents - currentPremiumCents;
  if (difference === 0) return 'You would pay the same as today';
  return `You would pay ${dollars(Math.abs(difference))} ${difference < 0 ? 'less' : 'more'} a year`;
}
