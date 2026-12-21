import { createHash } from 'node:crypto';

import type { Carrier, Form, Question } from '@parity/carriers';
import type { OfferItem, Snapshot } from '@parity/contracts';
import { dollars, isAccepted, wordsOf } from '@parity/coverage';
import type { Review } from '@parity/coverage';

import { decisionsOf, evaluate } from '../comparison/evaluate.js';
import type { Client } from '../comparison/evaluate.js';
import type { Refusal, StoredPolicy } from '../database/models.js';

/** What the client agrees to when signing. It only speaks of accepting when something is to accept. */
function statementOf({ items, answers }: Pick<Snapshot, 'items' | 'answers'>): string {
  const hasAsked = items.some(({ acceptedBecause }) => acceptedBecause !== null);
  const count = answers.length;
  const facts = [
    hasAsked
      ? 'I have read what changes, I accept each item that I marked as accepted'
      : 'I have read this offer',
    count === 1 && 'the 1 answer about my business is correct',
    count > 1 && `the ${count} answers about my business are correct`,
  ].filter(Boolean);
  return `${facts.join(', and ')}. I want to replace my current policy with this one.`;
}

/** The parts of a snapshot that are not worked out from the case as it is now. */
type Sent = Pick<Snapshot, 'startsOn' | 'sentAt' | 'message' | 'previous'>;

/**
 * What the stored case says now: as the client would see it, and as `canBind` checks it. Sending
 * stores it. Binding makes it again and compares, with the parts in `Sent` of the one that was
 * sent. Null when there is no quote.
 */
export function describeNow(
  policy: StoredPolicy,
  client: Client,
  carrier: Carrier,
  sent: Sent,
): { snapshot: Snapshot; review: Review } | null {
  const evaluated = evaluate(carrier, client, decisionsOf(policy, carrier));
  if (evaluated.status !== 'quoted') return null;
  const { quoted, findings, endorsements, decisions } = evaluated;
  const { premiumCents, breakdown } = quoted;
  const { accepted } = decisions;

  const items = findings.map((finding): OfferItem => {
    const { itemId } = finding;
    const acceptance = accepted[itemId];
    return {
      finding,
      currentFrom: policy.confirmed[itemId]?.how === 'corrected' ? 'agent' : 'policy',
      quoteFrom: itemId in quoted.supplied ? 'agent' : 'carrier',
      acceptedBecause: isAccepted(finding, acceptance) ? (acceptance?.reason ?? null) : null,
      words: wordsOf(finding),
    };
  });
  const answers = answersOf(client.form);
  const { startsOn, sentAt, message, previous } = sent;
  const snapshot: Snapshot = {
    policyId: policy._id.toString(),
    policySha256: policy.sha256,
    business: policy.title,
    carrier: { id: carrier.id, name: carrier.name },
    premiumCents,
    currentPremiumCents: client.currentPremiumCents,
    startsOn,
    breakdown: breakdown.map(({ label, amountCents }) => ({ label, amountCents })),
    endorsements: endorsements.map(({ id, label, priceCents }) => ({ id, label, priceCents })),
    items,
    answers,
    statement: statementOf({ items, answers }),
    sentAt,
    message,
    previous,
  };
  const review = { premiumCents, findings, accepted, fingerprint: fingerprint(snapshot) };
  return { snapshot, review };
}

/**
 * Every answer on the form. Also one that only other carriers ask for, such as the number of
 * employees: it describes the business that is being insured, and it can decide what matters.
 */
function answersOf({ questions, answers }: Form): Snapshot['answers'] {
  return questions.flatMap(({ question }) => {
    const { id, clientText: text } = question;
    const value = answers[id];
    if (value === undefined) return [];
    return [{ id, text, value, answer: wordsOfAnswer(question, value) }];
  });
}

function wordsOfAnswer(question: Question, value: boolean | number | string): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (question.type === 'choice') {
    return question.options.find((option) => option.value === value)?.label ?? String(value);
  }
  return question.type === 'money' ? dollars(Number(value)) : value.toLocaleString('en-US');
}

/** The last offer that came back, beside the one that would go out now. */
export function previousOf(refusal: Refusal | undefined, items: OfferItem[]): Snapshot['previous'] {
  if (!refusal) return null;
  return {
    carrierName: refusal.carrier.name,
    sentBackAt: refusal.at.toISOString(),
    note: refusal.note,
    items: refusal.items.map((refused) => {
      const item = items.find(({ finding }) => finding.itemId === refused.itemId);
      return { ...refused, now: item ? nowText(item) : '' };
    }),
  };
}

function nowText({ finding: { result }, acceptedBecause, words: { offered } }: OfferItem): string {
  if (acceptedBecause !== null) return `${offered}, and you are asked about it again`;
  if (result === 'same') return `${offered}, the same as today`;
  return result === 'improved' || result === 'gained' ? `${offered}, better than today` : offered;
}

/** Stands for what the client could agree to: everything but the time and what is said around it. */
export const contentOf = (snapshot: Snapshot): string =>
  fingerprint({ ...snapshot, sentAt: '', message: null, previous: null });

/**
 * Stands for everything in a snapshot. The client signs it, and binding needs the same one again,
 * so any difference at all ends the signature. The order of keys does not matter, because a
 * database may change it. The order of lists does, because the client sees it.
 */
export const fingerprint = (snapshot: Snapshot): string =>
  createHash('sha256').update(JSON.stringify(snapshot, withSortedKeys)).digest('hex');

const withSortedKeys = (_key: string, value: unknown): unknown =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)))
    : value;
