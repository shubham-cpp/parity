import { blocksBinding, compareItem, itemIds } from '@parity/coverage';
import type { ItemId, Policy, Value } from '@parity/coverage';

import type { Carrier, Endorsement } from './carrier.js';
import { askedFor, neededQuestions, questionsOf } from './merge.js';
import type { Form } from './merge.js';
import { meets } from './questions.js';
import type { Answers, Condition } from './questions.js';

export interface Quote {
  status: 'quoted';
  carrierId: string;
  /** For one year. Always the sum of the breakdown. */
  premiumCents: number;
  breakdown: { label: string; amountCents: number }[];
  cover: Policy;
  /** Ids of the endorsements included. */
  endorsements: string[];
  /** The values in `cover` that came from the agent, because the carrier left them unknown. */
  supplied: SuppliedValues;
}

export type SuppliedValues = { readonly [I in ItemId]?: Value<I> | undefined };

/** What the agent decides about a quote. */
export interface Choices {
  endorsements?: readonly string[];
  /** Values the agent got from the carrier. One is used only where the quote says `unknown`. */
  supplied?: SuppliedValues;
}

export type QuoteResult =
  | Quote
  | { status: 'declined'; carrierId: string; reasons: string[] }
  /** Some answers are missing, so the carrier can neither quote nor decline yet. Ids on the form. */
  | { status: 'incomplete'; carrierId: string; missing: string[] };

/** Holds for every carrier, whatever its definition says. */
const ownersDeclined = {
  when: { question: 'rents_premises', is: false } satisfies Condition,
  reason:
    'Parity only compares insurance for businesses that rent all their premises, because it does not check building coverage.',
};

/** What a carrier receives. Answers that only others asked for are left out and cannot affect it. */
export const answersFor = (carrier: Carrier, { answers }: Form): Answers =>
  Object.fromEntries(
    neededQuestions(carrier, (id) => answers[id])
      .filter(({ id }) => answers[id] !== undefined)
      .map(({ id }) => [id, answers[id]]),
  );

const unansweredFor = (carrier: Carrier, { answers }: Form) =>
  neededQuestions(carrier, (id) => answers[id]).filter(({ id }) => answers[id] === undefined);

/** Whether the carrier still needs an answer, so that its quote is `incomplete`. */
export const needsAnswers = (carrier: Carrier, form: Form) =>
  unansweredFor(carrier, form).length > 0;

/** A carrier's own decision, from its definition and the answers it needs itself. */
export function quote(carrier: Carrier, form: Form, choices: Choices = {}): QuoteResult {
  const carrierId = carrier.id;
  const unanswered = unansweredFor(carrier, form);
  if (unanswered.length > 0) {
    const missing = new Set(unanswered.map((question) => askedFor(form, question).id));
    return { status: 'incomplete', carrierId, missing: [...missing] };
  }

  const answers = answersFor(carrier, form);
  const reasons = [ownersDeclined, ...carrier.declines].filter(({ when }) =>
    meets(when, answers[when.question]),
  );
  if (reasons.length > 0) {
    return { status: 'declined', carrierId, reasons: reasons.map(({ reason }) => reason) };
  }
  return price(carrier, answers, choices);
}

function price(
  carrier: Carrier,
  answers: Answers,
  { endorsements: ids = [], supplied = {} }: Choices,
): Quote {
  const { baseCents, perThousand, adjustments, minimumCents } = carrier.rating;
  const endorsements = findEndorsements(carrier, ids);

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
      .filter(({ when }) => meets(when, answers[when.question]))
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

  const cover = coverFor(carrier, answers, endorsements);
  const used = Object.fromEntries(
    itemIds
      .filter((itemId) => cover[itemId].status === 'unknown')
      .map((itemId) => [itemId, supplied[itemId]] as const)
      .filter(([, value]) => value && value.status !== 'unknown'),
  );

  return {
    status: 'quoted',
    carrierId: carrier.id,
    premiumCents: sum(breakdown),
    breakdown,
    cover: { ...cover, ...used },
    endorsements: endorsements.map(({ id }) => id),
    supplied: used,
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
      throw new RangeError(`"${endorsement.label}" and "${clash.label}" change the same coverage`);
    }
  }
  return found;
}

/** Whether both set the same item. A policy can have only one of them. */
export function overlaps(a: Endorsement, b: Endorsement): boolean {
  return Object.keys(a.sets).some((itemId) => itemId in b.sets);
}

/** What the policy says, before anything the agent supplies. */
export function coverFor(
  carrier: Carrier,
  answers: Answers,
  endorsements: readonly Endorsement[],
): Policy {
  const values = itemIds.map((itemId): [ItemId, Value] => {
    // The last endorsement that sets an item decides it.
    const endorsed = endorsements.findLast(({ sets }) => Object.hasOwn(sets, itemId))?.sets[itemId];
    if (endorsed) return [itemId, endorsed];
    const value = carrier.cover[itemId];
    if (value.status !== 'from_answer') return [itemId, value];
    const amount = Number(answers[value.question] ?? 0);
    return [itemId, amount > 0 ? { status: 'stated', value: amount } : { status: 'not_included' }];
  });
  // SAFETY: there is one entry for every catalogue item, and each value comes from that item's cover.
  return Object.fromEntries(values) as Policy;
}

export type RestoreOptions =
  | { offered: true; options: RestoreOption[] }
  /** `question` is the one on the form to answer differently, when that would restore the coverage. */
  | { offered: false; reason: string; question?: string };

export interface RestoreOption {
  endorsementId: string;
  label: string;
  /**
   * False when this improves the item but still leaves less than the client has now. It says
   * nothing about other items, such as this coverage's own deductible. Compare `quote` again to see
   * those.
   */
  matchesCurrent: boolean;
  /** Other items that get worse, because this replaces an endorsement that also covered them. */
  makesWorse: ItemId[];
  changeCents: number;
  /** The whole quote, priced again with this endorsement. */
  quote: Quote;
}

/** The endorsements that would bring back one item, cheapest first, or the reason there are none. */
export function restoreOptions(
  carrier: Carrier,
  form: Form,
  quoted: Quote,
  current: Policy,
  itemId: ItemId,
): RestoreOptions {
  if (quoted.carrierId !== carrier.id) {
    throw new RangeError(`This quote is not from ${carrier.name}`);
  }
  // Quote again with the same choices, because the answers may have changed since.
  const base = quote(carrier, form, quoted);
  if (base.status !== 'quoted') {
    return {
      offered: false,
      reason: `${carrier.name} cannot quote with the answers as they are now.`,
    };
  }

  const options: RestoreOption[] = [];
  for (const endorsement of carrier.endorsements) {
    if (!(itemId in endorsement.sets)) continue;
    // A bigger spoilage endorsement replaces a smaller one; both cannot apply.
    const kept = carrier.endorsements.filter(
      (other) => base.endorsements.includes(other.id) && !overlaps(other, endorsement),
    );
    const repriced = quote(carrier, form, {
      endorsements: [...kept, endorsement].map(({ id }) => id),
      supplied: quoted.supplied,
    });
    if (repriced.status !== 'quoted') continue;
    const change = (id: ItemId) => compareItem(id, base.cover, repriced.cover).result;
    if (!['improved', 'gained', 'unclear'].includes(change(itemId))) continue;
    options.push({
      endorsementId: endorsement.id,
      label: endorsement.label,
      matchesCurrent: !blocksBinding(compareItem(itemId, current, repriced.cover).result),
      makesWorse: itemIds.filter(
        (id) => base.cover[id].status !== 'unknown' && blocksBinding(change(id)),
      ),
      changeCents: repriced.premiumCents - base.premiumCents,
      quote: repriced,
    });
  }
  if (options.length > 0) {
    return { offered: true, options: options.toSorted((a, b) => a.changeCents - b.changeCents) };
  }

  const cover = carrier.cover[itemId];
  const source =
    cover.status === 'from_answer' &&
    questionsOf(carrier).find(({ ask }) => ask.id === cover.question);
  if (source) {
    const { id, text } = askedFor(form, source.ask);
    return {
      offered: false,
      reason: `This follows the answer to "${text}" To change the coverage, change that answer.`,
      question: id,
    };
  }
  const hasOne = carrier.endorsements.some(
    ({ id, sets }) => itemId in sets && base.endorsements.includes(id),
  );
  const more = hasOne ? ' beyond what is already added' : '';
  return {
    offered: false,
    reason: `${carrier.name} does not offer an endorsement for this${more}.`,
  };
}
