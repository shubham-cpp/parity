import { hasText } from '@parity/coverage';
import { z } from 'zod';

import { anyValueSchema, findingSchema, itemIdSchema } from './coverage.js';
import { carrierNameSchema, policyRefSchema } from './submission.js';

export const textSchema = (max: number) =>
  z.string().trim().max(max).refine(hasText, 'Enter at least one letter or number');

/** What the agent and the client can write to each other. */
export const noteLength = 500;

/** Long enough for a short sentence. Nobody can check that it is a good one. */
export const reasonLength = { min: 10, max: 500 } as const;

/**
 * `PUT …/acceptances/:itemId`: why the client may accept this. What it is about is not sent,
 * because the revision says which state the agent saw.
 */
export const acceptRequestSchema = z.strictObject({
  reason: textSchema(reasonLength.max).min(
    reasonLength.min,
    `Enter at least ${reasonLength.min} characters`,
  ),
});
export type AcceptRequest = z.infer<typeof acceptRequestSchema>;

/** Why a carrier gives no price. It never stops the other carriers. */
const noQuoteSchemas = [
  z.strictObject({ status: z.literal('declined'), reasons: z.array(z.string()) }),
  z.strictObject({
    status: z.literal('incomplete'),
    /** The questions on the form that this carrier still needs. */
    missing: z.array(z.strictObject({ id: z.string(), text: z.string() })),
  }),
  /** A fault of ours while working out this one quote. */
  z.strictObject({ status: z.literal('failed') }),
] as const;

const price = {
  /** For one year. */
  premiumCents: z.int().nonnegative(),
  /** Compared with what the client pays now: below 0 when the quote costs less. */
  differenceCents: z.int().nullable(),
};

/** How many items have each result that is a difference. */
const countsSchema = z.strictObject({
  lost: z.int(),
  reduced: z.int(),
  unclear: z.int(),
  improved: z.int(),
  gained: z.int(),
});
export type Counts = z.infer<typeof countsSchema>;

const quoteSummarySchema = z.strictObject({
  carrier: carrierNameSchema,
  result: z.discriminatedUnion('status', [
    z.strictObject({
      status: z.literal('quoted'),
      ...price,
      counts: countsSchema,
      /** The items that are lost, reduced or unclear, most serious first. */
      problems: z.array(findingSchema),
      /** The first of them that is not resolved, and the cheapest endorsement that restores it. */
      worstOpen: z
        .strictObject({ itemId: itemIdSchema, restoreCents: z.int().nullable() })
        .nullable(),
      /** Labels of the endorsements that the agent added. The price and the counts include them. */
      endorsements: z.array(z.string()),
      /** How many things the agent still has to resolve. */
      open: z.int(),
    }),
    ...noQuoteSchemas,
  ]),
});
export type QuoteSummary = z.infer<typeof quoteSummarySchema>;

/** `GET /policies/:id/quotes` */
export const quotesViewSchema = policyRefSchema.extend({ quotes: z.array(quoteSummarySchema) });
export type QuotesView = z.infer<typeof quotesViewSchema>;

const restoreSchema = z.discriminatedUnion('offered', [
  z.strictObject({
    offered: z.literal(true),
    options: z.array(
      z.strictObject({
        endorsementId: z.string(),
        label: z.string(),
        /** False when the client would still have less than now. */
        matchesCurrent: z.boolean(),
        /** Other items that get worse, because it takes the place of another endorsement. */
        makesWorse: z.array(itemIdSchema),
        /** What it adds to the yearly price. */
        changeCents: z.int(),
        premiumCents: z.int().nonnegative(),
      }),
    ),
  }),
  z.strictObject({
    offered: z.literal(false),
    reason: z.string(),
    /** The question whose answer decides this coverage, if there is one. */
    question: z.string().optional(),
  }),
]);

const reviewItemSchema = z.strictObject({
  finding: findingSchema,
  /** Whether the carrier left the value out, so that the agent has to supply it. */
  canSupply: z.boolean(),
  /** Whether the value of the quote came from the agent. */
  isSupplied: z.boolean(),
  /** What the agent supplied for other answers than the ones now. It does not count, only helps. */
  suppliedBefore: anyValueSchema.nullable(),
  /** Why the client is asked to accept this, as it is now. Null when nobody asks for that. */
  acceptedBecause: z.string().nullable(),
  /** How to bring the coverage back. Null when nothing is lost, reduced or unclear. */
  restore: restoreSchema.nullable(),
});
export type ReviewItem = z.infer<typeof reviewItemSchema>;

/** What an agent can resolve. The other rules of `canBind` are about the client's signature. */
const agentBlockSchema = z.discriminatedUnion('rule', [
  z.strictObject({ rule: z.literal('premium_invalid') }),
  z.strictObject({ rule: z.literal('loss_not_resolved'), itemId: itemIdSchema }),
  z.strictObject({ rule: z.literal('value_unclear'), itemId: itemIdSchema }),
]);
export type AgentBlock = z.infer<typeof agentBlockSchema>;

/** `GET /policies/:id/reviews/:carrierId`: one quote beside the current policy. */
export const reviewViewSchema = policyRefSchema.extend({
  carrier: carrierNameSchema,
  /**
   * What the client said when they last sent an offer back, whichever carrier it was from. Null
   * while an offer is out.
   */
  returned: z
    .strictObject({
      carrier: z.string(),
      items: z.array(itemIdSchema),
      note: z.string().nullable(),
    })
    .nullable(),
  result: z.discriminatedUnion('status', [
    z.strictObject({
      status: z.literal('quoted'),
      ...price,
      breakdown: z.array(z.strictObject({ label: z.string(), amountCents: z.int() })),
      /** The ones that the agent added. */
      endorsements: z.array(
        z.strictObject({ id: z.string(), label: z.string(), priceCents: z.int().nonnegative() }),
      ),
      /** Every item, in the order that `compare` gives. */
      items: z.array(reviewItemSchema),
      /** When empty, the client can review and sign. */
      blocks: z.array(agentBlockSchema),
    }),
    ...noQuoteSchemas,
  ]),
});
export type ReviewView = z.infer<typeof reviewViewSchema>;
