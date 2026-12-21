import { isDeepStrictEqual } from 'node:util';

import { answersFor, businessFrom, quote, restoreOptions } from '@parity/carriers';
import type { Carrier, Form, Quote, SuppliedValues } from '@parity/carriers';
import type { AgentBlock, Counts, QuoteSummary, ReviewItem, ReviewView } from '@parity/contracts';
import { blocksBinding, canBind, compare, isAccepted } from '@parity/coverage';
import type { BindBlock, Finding, Policy } from '@parity/coverage';

import type { Decisions, StoredPolicy } from '../database/models.js';

/** What every quote for one client is worked out from. */
export interface Client {
  current: Policy;
  form: Form;
  currentPremiumCents: number | null;
}

const noDecisions: Decisions = { endorsements: [], supplied: {}, accepted: {} };

export const decisionsOf = ({ reviews }: Pick<StoredPolicy, 'reviews'>, { id }: Carrier) =>
  reviews[id] ?? noDecisions;

type NoQuote = Extract<ReviewView['result'], { status: 'declined' | 'incomplete' | 'failed' }>;

/**
 * Quotes, compares and lists what is open, from the stored answers and decisions. It runs for every
 * request, so a changed answer or policy value can never leave an old result behind.
 */
export function evaluate(carrier: Carrier, client: Client, decisions: Decisions) {
  const { current, form } = client;
  const { accepted } = decisions;
  const answers = answersFor(carrier, form);
  // SAFETY: Each supplied value was parsed with the schema of its own item before it was stored.
  const supplied = Object.fromEntries(
    Object.entries(decisions.supplied).flatMap(([itemId, given]) =>
      isDeepStrictEqual(given.answers, answers) ? [[itemId, given.value]] : [],
    ),
  ) as SuppliedValues;
  const endorsements = carrier.endorsements.filter(({ id }) => decisions.endorsements.includes(id));
  const quoted = quote(carrier, form, { supplied, endorsements: endorsements.map(({ id }) => id) });
  if (quoted.status !== 'quoted') return noQuote(quoted, form);

  const { premiumCents } = quoted;
  const findings = compare(current, quoted.cover, businessFrom(form.answers));
  const decision = canBind({ premiumCents, findings, accepted });
  return {
    status: 'quoted' as const,
    quoted,
    endorsements,
    findings,
    decisions,
    differenceCents:
      client.currentPremiumCents === null ? null : premiumCents - client.currentPremiumCents,
    blocks: decision.allowed ? [] : decision.blocks.filter(isForAgent),
  };
}
type Evaluated = Extract<ReturnType<typeof evaluate>, { status: 'quoted' }>;

/**
 * Takes out every decision that is not about the quotes as they are now. This runs with each
 * change, so a decision that stopped counting is gone, and does not come back when the old values
 * do.
 */
export function settle(
  carriers: readonly Carrier[],
  client: Client,
  reviews: StoredPolicy['reviews'],
): StoredPolicy['reviews'] {
  const settled = carriers.flatMap((carrier) =>
    reviews[carrier.id]
      ? [[carrier.id, settleOne(carrier, client, decisionsOf({ reviews }, carrier))] as const]
      : [],
  );
  return { ...reviews, ...Object.fromEntries(settled) };
}

function settleOne(carrier: Carrier, client: Client, decisions: Decisions): Decisions {
  let result;
  try {
    result = evaluate(carrier, client, decisions);
  } catch {
    return decisions; // A faulty carrier shows no quote, and must not stop the agent from saving.
  }
  // While an answer is missing, there is nothing to hold a decision against. It is checked after.
  if (result.status === 'incomplete') return decisions;

  const answers = answersFor(carrier, client.form);
  const supplied = Object.entries(decisions.supplied).map(
    ([itemId, given]) =>
      [
        itemId,
        isDeepStrictEqual(given.answers, answers) ? given : { ...given, answers: null },
      ] as const,
  );
  const findings = result.status === 'quoted' ? result.findings : [];
  const accepted = findings
    .filter((finding) => isAccepted(finding, decisions.accepted[finding.itemId]))
    .map(({ itemId }) => [itemId, decisions.accepted[itemId]] as const);
  return {
    endorsements: decisions.endorsements,
    supplied: Object.fromEntries(supplied),
    accepted: Object.fromEntries(accepted),
  };
}

/** The rest is settled by the client, who acknowledges what was accepted and signs. */
function isForAgent(block: BindBlock): block is AgentBlock {
  const { rule } = block;
  return rule === 'loss_not_resolved' || rule === 'value_unclear' || rule === 'premium_invalid';
}

function noQuote(
  result: Exclude<ReturnType<typeof quote>, { status: 'quoted' }>,
  { questions }: Form,
): NoQuote {
  if (result.status === 'declined') return { status: 'declined', reasons: result.reasons };
  return {
    status: 'incomplete',
    missing: questions
      .filter(({ question }) => result.missing.includes(question.id))
      .map(({ question: { id, text } }) => ({ id, text })),
  };
}

/** A quote in the list of all carriers. */
export function summaryOf(
  carrier: Carrier,
  client: Client,
  evaluated: Evaluated,
): QuoteSummary['result'] {
  const { quoted, findings, endorsements, differenceCents, blocks } = evaluated;
  const count = (wanted: keyof Counts) => findings.filter(({ result }) => result === wanted).length;
  const problems = findings.filter(({ result }) => blocksBinding(result));
  const worst = problems.find(({ itemId }) =>
    blocks.some((block) => 'itemId' in block && block.itemId === itemId),
  );
  return {
    status: 'quoted',
    premiumCents: quoted.premiumCents,
    differenceCents,
    counts: {
      lost: count('lost'),
      reduced: count('reduced'),
      unclear: count('unclear'),
      improved: count('improved'),
      gained: count('gained'),
    },
    problems,
    worstOpen: worst
      ? {
          itemId: worst.itemId,
          restoreCents: cheapestFor(restoreFor(carrier, client, quoted, worst)),
        }
      : null,
    endorsements: endorsements.map(({ label }) => label),
    open: blocks.length,
  };
}

/** One quote with everything an agent needs to resolve it. */
export function reviewOf(
  carrier: Carrier,
  client: Client,
  evaluated: Evaluated,
): ReviewView['result'] {
  const { quoted, findings, endorsements, differenceCents, blocks, decisions } = evaluated;
  return {
    status: 'quoted',
    premiumCents: quoted.premiumCents,
    differenceCents,
    breakdown: quoted.breakdown,
    endorsements: endorsements.map(({ id, label, priceCents }) => ({ id, label, priceCents })),
    items: findings.map((finding): ReviewItem => {
      const { itemId } = finding;
      const isSupplied = itemId in quoted.supplied;
      const acceptance = decisions.accepted[itemId];
      return {
        finding,
        isSupplied,
        canSupply: isSupplied || finding.quote.status === 'unknown',
        suppliedBefore: isSupplied ? null : (decisions.supplied[itemId]?.value ?? null),
        acceptedBecause: isAccepted(finding, acceptance) ? (acceptance?.reason ?? null) : null,
        restore: restoreFor(carrier, client, quoted, finding),
      };
    }),
    blocks,
  };
}

function restoreFor(
  carrier: Carrier,
  { form, current }: Client,
  quoted: Quote,
  { itemId, result }: Finding,
): ReviewItem['restore'] {
  // What the current policy does not say cannot be brought back.
  if (!blocksBinding(result) || current[itemId].status === 'unknown') return null;
  const restore = restoreOptions(carrier, form, quoted, current, itemId);
  if (!restore.offered) return restore;
  const options = restore.options.map(({ quote: { premiumCents }, ...option }) => ({
    ...option,
    premiumCents,
  }));
  return { offered: true, options };
}

/** The lowest price for as much as today, without making anything else worse. */
function cheapestFor(restore: ReviewItem['restore']): number | null {
  const options = restore?.offered ? restore.options : []; // cheapest first
  const full = options.find((option) => option.matchesCurrent && option.makesWorse.length === 0);
  return full?.changeCents ?? null;
}
