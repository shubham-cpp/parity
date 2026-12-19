import { compareItem, itemIds, type ItemId, type Policy, type Value } from '@parity/coverage';
import type { Carrier, Endorsement } from './carrier.js';
import { relevantQuestions, type Form } from './merge.js';
import { meets, type Answers } from './questions.js';

export interface Quote {
  status: 'quoted';
  carrierId: string;
  /** For one year. Always the sum of the breakdown. */
  premiumCents: number;
  breakdown: { label: string; amountCents: number }[];
  cover: Policy;
  /** Ids of the endorsements included. */
  endorsements: string[];
}

export type QuoteResult =
  | Quote
  | { status: 'declined'; carrierId: string; reasons: string[] }
  /** Some answers are missing, so the carrier can neither quote nor decline yet. */
  | { status: 'incomplete'; carrierId: string; missing: string[] };

/** A carrier's own decision, from its definition and the merged form only. */
export function quote(
  carrier: Carrier,
  { answers }: Form,
  endorsementIds: readonly string[] = [],
): QuoteResult {
  const carrierId = carrier.id;
  const missing = relevantQuestions(carrier, answers)
    .map(({ id }) => id)
    .filter((id) => answers[id] === undefined);
  if (missing.length > 0) return { status: 'incomplete', carrierId, missing };

  const reasons = carrier.declines.filter(({ when }) => meets(when, answers));
  if (reasons.length > 0) {
    return { status: 'declined', carrierId, reasons: reasons.map(({ reason }) => reason) };
  }
  return price(carrier, answers, endorsementIds);
}

/** Every carrier's result. Each is worked out alone, so one decline cannot affect another. */
export function quoteAll(carriers: readonly Carrier[], form: Form): QuoteResult[] {
  return carriers.map((carrier) => quote(carrier, form));
}

function price(carrier: Carrier, answers: Answers, endorsementIds: readonly string[]): Quote {
  const { baseCents, perThousand, adjustments, minimumCents } = carrier.rating;
  const endorsements = findEndorsements(carrier, endorsementIds);

  const rates = [
    { label: 'Base premium', amountCents: baseCents },
    ...perThousand.map(({ label, question, cents }) => ({
      label,
      amountCents: wholeDollars((Number(answers[question] ?? 0) * cents) / 1_000_00),
    })),
  ];
  const subtotal = sum(rates);
  const breakdown = [
    ...rates,
    ...adjustments
      .filter(({ when }) => meets(when, answers))
      .map(({ label, percent }) => ({
        label,
        amountCents: wholeDollars((subtotal * percent) / 100),
      })),
  ];
  const shortfall = minimumCents - sum(breakdown);
  if (shortfall > 0) breakdown.push({ label: 'Minimum premium', amountCents: shortfall });
  breakdown.push(
    ...endorsements.map(({ label, priceCents }) => ({ label, amountCents: priceCents })),
  );

  return {
    status: 'quoted',
    carrierId: carrier.id,
    premiumCents: sum(breakdown),
    breakdown,
    cover: coverFor(carrier, answers, endorsements),
    endorsements: endorsements.map(({ id }) => id),
  };
}

/** Each line is rounded to the dollar, halves up, so the lines always add up to the total. */
const wholeDollars = (cents: number) => Math.round(cents / 100) * 100 + 0; // + 0 turns -0 into 0

const sum = (lines: readonly { amountCents: number }[]) =>
  lines.reduce((total, { amountCents }) => total + amountCents, 0);

function findEndorsements(carrier: Carrier, ids: readonly string[]): Endorsement[] {
  const found = carrier.endorsements.filter(({ id }) => ids.includes(id));
  if (found.length !== ids.length) {
    throw new RangeError(`${carrier.name} cannot add these endorsements: ${ids.join(', ')}`);
  }
  for (const [index, endorsement] of found.entries()) {
    const clash = found.slice(index + 1).find((other) => overlaps(endorsement, other));
    if (clash) {
      throw new RangeError(`"${endorsement.label}" and "${clash.label}" change the same cover`);
    }
  }
  return found;
}

function overlaps(a: Endorsement, b: Endorsement): boolean {
  return Object.keys(a.sets).some((itemId) => itemId in b.sets);
}

function coverFor(
  carrier: Carrier,
  answers: Answers,
  endorsements: readonly Endorsement[],
): Policy {
  const base = itemIds.map((itemId): [ItemId, Value] => {
    const value = carrier.cover[itemId];
    if (value.status !== 'from_answer') return [itemId, value];
    const amount = Number(answers[value.question] ?? 0);
    return [itemId, amount > 0 ? { status: 'stated', value: amount } : { status: 'not_included' }];
  });
  return Object.assign(
    Object.fromEntries(base) as Policy,
    ...endorsements.map(({ sets }) => sets),
  ) as Policy;
}

export type RestoreOptions =
  { offered: true; options: RestoreOption[] } | { offered: false; reason: string };

export interface RestoreOption {
  endorsementId: string;
  label: string;
  /** False when this improves the quote but still leaves less than the client has now. */
  matchesCurrent: boolean;
  changeCents: number;
  /** The whole quote, priced again with this endorsement. */
  quote: Quote;
}

/** The endorsements that would bring back one item, cheapest first, or a plain statement that none do. */
export function restoreOptions(
  carrier: Carrier,
  form: Form,
  quoted: Quote,
  current: Policy,
  itemId: ItemId,
): RestoreOptions {
  const options = carrier.endorsements
    .filter(({ sets }) => itemId in sets)
    .map((endorsement): RestoreOption => {
      // A bigger spoilage endorsement replaces a smaller one; both cannot apply.
      const kept = findEndorsements(carrier, quoted.endorsements).filter(
        (other) => !overlaps(other, endorsement),
      );
      const repriced = price(
        carrier,
        form.answers,
        [...kept, endorsement].map(({ id }) => id),
      );
      const { result } = compareItem(itemId, current, repriced.cover);
      return {
        endorsementId: endorsement.id,
        label: endorsement.label,
        matchesCurrent: result === 'same' || result === 'improved',
        changeCents: repriced.premiumCents - quoted.premiumCents,
        quote: repriced,
      };
    })
    .filter((option) => {
      const { result } = compareItem(itemId, quoted.cover, option.quote.cover);
      return result === 'improved' || result === 'gained' || result === 'unclear';
    })
    .sort((a, b) => a.changeCents - b.changeCents);

  if (options.length > 0) return { offered: true, options };
  const more = quoted.endorsements.length > 0 ? ' beyond what is already added' : '';
  return {
    offered: false,
    reason: `${carrier.name} does not offer an endorsement for this${more}.`,
  };
}
