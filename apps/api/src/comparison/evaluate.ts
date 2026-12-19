import { businessFrom, quote, restoreOptions, type Carrier, type Form } from '@parity/carriers';
import type { AgentBlock, Counts, QuoteSummary, ReviewItem, ReviewView } from '@parity/contracts';
import {
  blocksBinding,
  canBind,
  compare,
  type BindBlock,
  type Finding,
  type Policy,
} from '@parity/coverage';
import type { StoredReview } from '../database/models.js';

/** What every quote for one client is worked out from. */
export interface Client {
  current: Policy;
  form: Form;
  currentPremiumCents: number | null;
}

/** What the agent decided about one carrier's quote. Nothing else about a review is stored. */
export type Decisions = Partial<Pick<StoredReview, 'endorsements' | 'supplied' | 'accepted'>>;

type NoQuote = Extract<ReviewView['result'], { status: 'declined' | 'incomplete' | 'failed' }>;

/**
 * Quotes, compares and lists what is open, from the stored answers and decisions. It runs for every
 * request, so a changed answer or policy value can never leave an old result behind.
 */
export function evaluate(carrier: Carrier, client: Client, decisions: Decisions) {
  const { current, form } = client;
  const { supplied = {}, accepted = {} } = decisions;
  const endorsements = carrier.endorsements.filter(({ id }) => decisions.endorsements?.[id]);
  const quoted = quote(carrier, form, { supplied, endorsements: endorsements.map(({ id }) => id) });
  if (quoted.status !== 'quoted') return noQuote(quoted, form);

  const { premiumCents } = quoted;
  const findings = compare(current, quoted.cover, businessFrom(form.answers));
  const decision = canBind({ carrierId: carrier.id, premiumCents, findings, accepted });
  return {
    status: 'quoted' as const,
    quoted,
    endorsements,
    findings,
    accepted,
    differenceCents:
      client.currentPremiumCents === null ? null : premiumCents - client.currentPremiumCents,
    blocks: decision.allowed ? [] : decision.blocks.filter(isForAgent),
  };
}
type Evaluated = Extract<ReturnType<typeof evaluate>, { status: 'quoted' }>;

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
export function summaryOf(evaluated: Evaluated): QuoteSummary['result'] {
  const { quoted, findings, endorsements, differenceCents, blocks } = evaluated;
  const count = (wanted: keyof Counts) => findings.filter(({ result }) => result === wanted).length;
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
    problems: findings.filter(({ result }) => blocksBinding(result)),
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
  const { quoted, findings, endorsements, differenceCents, blocks, accepted } = evaluated;
  return {
    status: 'quoted',
    premiumCents: quoted.premiumCents,
    differenceCents,
    breakdown: quoted.breakdown,
    endorsements: endorsements.map(({ id, label, priceCents }) => ({ id, label, priceCents })),
    items: findings.map((finding): ReviewItem => {
      const { itemId } = finding;
      const isSupplied = itemId in quoted.supplied;
      return {
        finding,
        isSupplied,
        canSupply: isSupplied || quoted.cover[itemId].status === 'unknown',
        acceptance: accepted[itemId] ?? null,
        restore: blocksBinding(finding.result) ? restoreFor(finding) : null,
      };
    }),
    blocks,
  };

  function restoreFor({ itemId }: Finding): ReviewItem['restore'] {
    const restore = restoreOptions(carrier, client.form, quoted, client.current, itemId);
    if (!restore.offered) return restore;
    const options = restore.options.map(({ quote: { premiumCents }, ...option }) => ({
      ...option,
      premiumCents,
    }));
    return { offered: true, options };
  }
}
