import { createHash } from 'node:crypto';
import type { Carrier, Form } from '@parity/carriers';
import type { Snapshot } from '@parity/contracts';
import { isAccepted, type Review } from '@parity/coverage';
import { decisionsOf, evaluate, type Client } from '../comparison/evaluate.js';
import type { StoredPolicy } from '../database/models.js';

/** The one sentence that the client agrees to when signing. */
export const statement =
  'I have read what changes, I accept the items I checked, and I want to replace my current policy with this one.';

/**
 * What the stored case says now: as the client would see it, and as `canBind` checks it. Sending
 * stores it. Binding makes it again and compares, with the statement and the time of the one that was
 * sent, because those are the only parts that are not worked out. Null when there is no quote.
 */
export function describeNow(
  policy: StoredPolicy,
  client: Client,
  carrier: Carrier,
  sent: Pick<Snapshot, 'statement' | 'sentAt'>,
): { snapshot: Snapshot; review: Review } | null {
  const evaluated = evaluate(carrier, client, decisionsOf(policy, carrier));
  if (evaluated.status !== 'quoted') return null;
  const { quoted, findings, endorsements, decisions } = evaluated;
  const { premiumCents, breakdown } = quoted;
  const { accepted } = decisions;

  const snapshot: Snapshot = {
    policyId: policy._id.toString(),
    policySha256: policy.sha256,
    business: policy.title,
    carrier: { id: carrier.id, name: carrier.name },
    premiumCents,
    currentPremiumCents: client.currentPremiumCents,
    breakdown: breakdown.map(({ label, amountCents }) => ({ label, amountCents })),
    endorsements: endorsements.map(({ id, label, priceCents }) => ({ id, label, priceCents })),
    items: findings.map((finding) => {
      const { itemId } = finding;
      const acceptance = accepted[itemId];
      return {
        finding,
        currentFrom: policy.confirmed[itemId]?.how === 'corrected' ? 'agent' : 'policy',
        quoteFrom: itemId in quoted.supplied ? 'agent' : 'carrier',
        acceptedBecause: isAccepted(finding, acceptance) ? (acceptance?.reason ?? null) : null,
      };
    }),
    answers: answersOf(client.form),
    ...sent,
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
    const { id, text, type } = question;
    const answer = answers[id];
    if (answer === undefined) return [];
    const label =
      question.type === 'choice' && question.options.find(({ value }) => value === answer)?.label;
    return [{ id, text, type, answer: label || answer }];
  });
}

/**
 * Stands for everything in a snapshot. The client signs it, and binding needs the same one again, so
 * any difference at all ends the signature. The order of keys does not matter, because a database may
 * change it. The order of lists does, because the client sees it.
 */
export const fingerprint = (snapshot: Snapshot): string =>
  createHash('sha256').update(JSON.stringify(snapshot, withSortedKeys)).digest('hex');

const withSortedKeys = (_key: string, value: unknown): unknown =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
    : value;
