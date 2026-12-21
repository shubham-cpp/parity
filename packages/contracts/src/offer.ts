import { itemIds } from '@parity/coverage';
import type { ItemWords, Signature } from '@parity/coverage';
import { z } from 'zod';

import { yearlyPriceSchema } from './answers.js';
import { findingSchema, itemIdSchema } from './coverage.js';
import { noteLength } from './limits.js';
import { offerStateSchema } from './policy.js';
import { textSchema } from './review.js';
import { startDaySchema } from './start-day.js';
import { carrierNameSchema, policyRefSchema } from './submission.js';

/** One item as the client sees it. */
const offerItemSchema = z.strictObject({
  finding: findingSchema,
  /** Who gave today's value: the policy as it was read, or the agent, who entered it. */
  currentFrom: z.enum(['policy', 'agent']),
  /** Who gave the new value: the carrier in its quote, or the agent, who asked the carrier. */
  quoteFrom: z.enum(['carrier', 'agent']),
  /** The agent's reason why the client may accept this. Null when there is nothing to accept. */
  acceptedBecause: z.string().nullable(),
  /** Everything else that the client reads about it, as it was worded when it was sent. */
  words: z.strictObject({
    label: z.string(),
    explanation: z.string(),
    result: z.string(),
    today: z.string(),
    offered: z.string(),
    accepting: z.string().nullable(),
  }) satisfies z.ZodType<ItemWords>,
});
export type OfferItem = z.infer<typeof offerItemSchema>;

/**
 * What the agent sent, as it was then. The client sees this and never live data. The fingerprint
 * covers every field, so whatever is added here is signed for as well.
 */
export const snapshotSchema = z.strictObject({
  policyId: z.string(),
  /** Identifies the PDF of the current policy. */
  policySha256: z.string(),
  business: z.string(),
  carrier: carrierNameSchema,
  /** For one year. */
  premiumCents: z.int().nonnegative(),
  currentPremiumCents: yearlyPriceSchema.nullable(),
  /** The first day of the new policy, which the agent chose. */
  startsOn: startDaySchema,
  breakdown: z.array(z.strictObject({ label: z.string(), amountCents: z.int() })),
  endorsements: z.array(
    z.strictObject({ id: z.string(), label: z.string(), priceCents: z.int().nonnegative() }),
  ),
  /** Every item, most serious first. */
  items: z.array(offerItemSchema),
  /**
   * What the agent answered about the business: the question as one asks the client, the answer,
   * and the answer in words.
   */
  answers: z.array(
    z.strictObject({
      id: z.string(),
      text: z.string(),
      value: z.union([z.boolean(), z.number(), z.string()]),
      answer: z.string(),
    }),
  ),
  /** What the agent writes to the client. */
  message: z.string().nullable(),
  /** The last offer that this client sent back, and how each item they refused stands in this one. */
  previous: z
    .strictObject({
      carrierName: z.string(),
      sentBackAt: z.iso.datetime(),
      note: z.string().nullable(),
      items: z.array(
        z.strictObject({
          itemId: itemIdSchema,
          label: z.string(),
          was: z.string(),
          now: z.string(),
        }),
      ),
    })
    .nullable(),
  /** The sentence that the client agrees to. */
  statement: z.string(),
  sentAt: z.iso.datetime(),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

/** What the client answered, and what came of it. */
const progress = {
  state: offerStateSchema,
  signature: z
    .strictObject({
      name: z.string(),
      /** Of the snapshot that was signed. */
      fingerprint: z.string(),
      acknowledged: z.array(itemIdSchema),
      at: z.iso.datetime(),
    })
    .nullable(),
  sentBack: z
    .strictObject({
      /** What the client does not want to give up. */
      items: z.array(itemIdSchema),
      note: z.string().nullable(),
      at: z.iso.datetime(),
    })
    .nullable(),
  bound: z.strictObject({ policyNumber: z.string(), at: z.iso.datetime() }).nullable(),
};

/** `GET /policies/:id/offer`, for the agent. */
export const offerViewSchema = policyRefSchema.extend({
  /** Null when nothing is out, and when `sent` says that something is but it cannot be read. */
  offer: z
    .strictObject({
      snapshot: snapshotSchema,
      ...progress,
      openedAt: z.iso.datetime().nullable(),
      /**
       * Why it cannot be bound now. `start_passed`: the first day of the new policy is over.
       * `quote_changed`: today's quote is not the one that was sent.
       */
      blocks: z.array(z.enum(['not_signed', 'start_passed', 'quote_changed'])),
    })
    .nullable(),
});
export type OfferView = z.infer<typeof offerViewSchema>;
export type Offer = NonNullable<OfferView['offer']>;

/** `POST /policies/:id/offer` */
export const sendRequestSchema = z.strictObject({
  carrierId: z.string().max(100),
  /** From today up to 90 days ahead. See `startDays`. */
  startsOn: startDaySchema,
  /** For example an answer to what the client wrote about the last offer. */
  message: textSchema(noteLength).nullable().default(null),
});
export type SendRequest = z.infer<typeof sendRequestSchema>;

/** The only reply with the secret part of the link. Only its hash is stored. */
export const sentViewSchema = offerViewSchema.extend({ token: z.string() });
export type SentView = z.infer<typeof sentViewSchema>;

/** Every reply to the client. It holds nothing about the agent's work, only what was sent. */
export const clientOfferSchema = z.strictObject({
  snapshot: snapshotSchema,
  fingerprint: z.string(),
  ...progress,
  /** When the demo deletes all of it. */
  expiresAt: z.iso.datetime(),
});
export type ClientOffer = z.infer<typeof clientOfferSchema>;

const acknowledgedSchema = z.array(itemIdSchema).max(itemIds.length);

/** `POST /client-offer/signature` */
export const signRequestSchema = z.strictObject({
  name: textSchema(100),
  /** Of what the client saw. */
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  /** A list, never one string: `'spoilage_deductible'.includes('spoilage')` is true. */
  acknowledged: acknowledgedSchema,
  /** To the statement. */
  agreed: z.literal(true),
}) satisfies z.ZodType<Signature>;
export type SignRequest = z.infer<typeof signRequestSchema>;

/** `POST /client-offer/refusal` */
export const refuseRequestSchema = z
  .strictObject({ items: acknowledgedSchema, note: textSchema(noteLength).nullable() })
  .refine(({ items, note }) => items.length > 0 || note !== null, 'Mark an item or write a note');
export type RefuseRequest = z.infer<typeof refuseRequestSchema>;
