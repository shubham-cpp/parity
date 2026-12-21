import { itemIds } from '@parity/coverage';
import type { ItemId, Policy, Value } from '@parity/coverage';
import { z } from 'zod';

import { policySchema } from './coverage.js';
import { nonEmpty } from './non-empty.js';

const { shape } = policySchema;

/** Why a value that was read was refused. The value is then `unknown`. */
export const failures = [
  'not_found', // the reading found nothing about this item
  'no_source', // the cited words are not in the document
  'wrong_page', // the cited words are on another page than the one given
  'wrong_item', // the cited words name only another item
  'not_supported', // the cited words do not hold the value
] as const;
export type Failure = (typeof failures)[number];

/** Where the cited words were found. `start` and `end` are positions in that page's text. */
const sourceSchema = z.strictObject({
  page: z.int().positive(),
  start: z.int().nonnegative(),
  end: z.int().positive(),
});
export type Source = z.infer<typeof sourceSchema>;

const mentionSchema = sourceSchema.extend({
  /** Whether it has words such as "replaced by" or "not". */
  mayChange: z.boolean(),
});
export type Mention = z.infer<typeof mentionSchema>;

/**
 * What was read for one item. The source of a value without a failure is real. That does not make
 * it right, so a person confirms each one. `extra`, `named` and `mentions` help that person to
 * look.
 */
export interface ExtractedItem<I extends ItemId = ItemId> {
  /** The value after the source check. */
  value: Value<I>;
  failure: Failure | null;
  /** What was read when the check refused it. Shown to the agent, never used as a value. */
  claimed: Value<I> | null;
  source: Source | null;
  /** What else its line says, such as a form number or a premium. */
  extra: string[];
  /** Whether its line names the item at all. */
  named: boolean;
  /** The other lines that could be about the item. Those that may change something come first. */
  mentions: Mention[];
}
export type Extracted = { [I in ItemId]: ExtractedItem<I> };

const perItem = <T>(build: (itemId: ItemId) => z.ZodType) =>
  // SAFETY: each caller builds every item from that item's own schema, so the object fits `T`.
  z.strictObject(
    Object.fromEntries(itemIds.map((itemId) => [itemId, build(itemId)])),
  ) as z.ZodType<T>;

const extractedShape = (itemId: ItemId) => ({
  value: shape[itemId],
  failure: z.enum(failures).nullable(),
  claimed: shape[itemId].nullable(),
  source: sourceSchema.nullable(),
  extra: z.array(z.string()),
  named: z.boolean(),
  mentions: z.array(mentionSchema),
});

/** Where the values came from, so that a stored result is never shown as a live one. */
export const originSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('live'), model: z.string() }),
  z.strictObject({
    kind: z.literal('recorded'),
    /** Why there was no live reading. */
    because: z.enum(['no_key', 'workspace_limit', 'daily_limit', 'reader_failed', 'prepared']),
    model: z.string(),
  }),
]);
export type Origin = z.infer<typeof originSchema>;

/**
 * Whether the agent accepted the value as it was read, or gave another one. `prepared` means that
 * nobody did: the demo took the value as it was read, for a visitor who skipped this step.
 */
const confirmations = ['accepted', 'corrected', 'prepared'] as const;

export interface Confirmed<I extends ItemId = ItemId> {
  value: Value<I>;
  how: (typeof confirmations)[number];
  /** When, by the server's clock. */
  at: string;
}
/** Why an item needs a closer look. Without one, it can still be wrong. */
export const reasons = [
  'no_value',
  'not_covered',
  'no_words',
  'not_named',
  'other_words',
  'turned',
  'other_amount',
  'other_line',
] as const;
export type Reason = (typeof reasons)[number];

/** What was seen that speaks against a value. It depends only on what was read. */
export interface Findings {
  reasons: Reason[];
  /** The word in its line that can turn the value around. */
  turnedBy: string | null;
}

export type PolicyItems = {
  [I in ItemId]: ExtractedItem<I> & { confirmed: Confirmed<I> | null; findings: Findings };
};

/**
 * Counts the changes to one policy, its answers and its decisions. Every change says as
 * `?revision=` which state the page showed. If that is not the stored one, the answer is 409 and
 * nothing changes.
 */
export const revisionSchema = z.int().nonnegative();
/** The same in an address. */
export const revisionQuerySchema = z
  .string()
  .regex(/^\d{1,9}$/, 'Say which revision the page showed')
  .transform(Number);

/** How far an offer is. Nothing in the case can be changed in any of these states. */
export const offerStateSchema = z.enum(['sent', 'opened', 'signed', 'sent_back', 'bound']);
export type OfferState = z.infer<typeof offerStateSchema>;

/** What is out with the client, if anything. */
export const sentSchema = z
  .strictObject({
    /** Null when another release stored the offer in a way that this one cannot read. */
    carrierId: z.string().nullable(),
    state: offerStateSchema,
  })
  .nullable();
export type Sent = z.infer<typeof sentSchema>;

const openedShape = {
  id: z.string(),
  revision: revisionSchema,
  title: z.string(),
  expiresAt: z.iso.datetime(),
  sent: sentSchema,
  /** The text of each page. It is untrusted: show it as text, never as HTML. */
  pages: z.array(z.string()),
};

/** The PDF was opened, but there are no values yet, so there is nothing to confirm either. */
const waitingPolicySchema = z.strictObject({
  ...openedShape,
  /**
   * `failed` covers a reading that gave no result and one that was cut off. Both can be tried again
   * with `POST /policies/:id/reading`, which is also how an `unread` policy is read.
   */
  state: z.enum(['unread', 'reading', 'failed']),
});

/** Typed as the `Policy` that the comparison takes. */
const wholePolicySchema: z.ZodType<Policy> = policySchema;

export const readPolicySchema = z.strictObject({
  ...openedShape,
  state: z.literal('read'),
  origin: originSchema,
  items: perItem<PolicyItems>((itemId) =>
    z.strictObject({
      ...extractedShape(itemId),
      confirmed: z
        .strictObject({ value: shape[itemId], how: z.enum(confirmations), at: z.iso.datetime() })
        .nullable(),
      findings: z.strictObject({
        reasons: z.array(z.enum(reasons)),
        turnedBy: z.string().nullable(),
      }),
    }),
  ),
  /** The policy to compare. Null until the agent has confirmed every item. */
  confirmedPolicy: wholePolicySchema.nullable(),
  /** Whether a carrier still needs an answer. True until the policy is confirmed. */
  needsAnswers: z.boolean(),
});
export type ReadPolicy = z.infer<typeof readPolicySchema>;

/** `GET /policies/:id` */
export const policyViewSchema = z.discriminatedUnion('state', [
  readPolicySchema,
  waitingPolicySchema,
]);
export type PolicyView = z.infer<typeof policyViewSchema>;

const confirmationSchemas = itemIds.map((itemId) =>
  z.strictObject({
    itemId: z.literal(itemId),
    /** The read value on the agent's screen. If it is not the stored one, nothing is confirmed. */
    read: shape[itemId],
    value: shape[itemId],
  }),
);

/** `PATCH /policies/:id`. Always one item. Only the prepared example has several confirmed at once. */
export const confirmRequestSchema = z.discriminatedUnion('itemId', nonEmpty(confirmationSchemas));
export type ConfirmRequest = z.infer<typeof confirmRequestSchema>;

/** `POST /policies` with JSON. An upload sends the PDF as the form field `file` instead. */
export const pickSampleSchema = z.strictObject({ sampleId: z.string().max(100) });

/** `GET /samples` */
export const samplesSchema = z.strictObject({
  samples: z.array(
    z.strictObject({
      id: z.string(),
      insured: z.string(),
      insurer: z.string(),
      about: z.string(),
    }),
  ),
  /** False in the public demo, which takes only the sample PDFs. */
  acceptsAnyPdf: z.boolean(),
});
export type Samples = z.infer<typeof samplesSchema>;

/** `POST /demo` */
export const demoSchema = z.strictObject({ expiresAt: z.iso.datetime() });
export type Demo = z.infer<typeof demoSchema>;

/** `GET /demo`: the demo of this browser, if it has one. Asking never starts one. */
export const currentDemoSchema = z.strictObject({
  demo: demoSchema
    .extend({
      /** Whether no policy was opened in it yet. */
      isEmpty: z.boolean(),
    })
    .nullable(),
});
export type CurrentDemo = z.infer<typeof currentDemoSchema>;

/** `POST /demo/fresh` */
export const freshDemoSchema = z.strictObject({
  /** The agent was asked, and knows that an offer which is out can then not be bound or taken back. */
  leaveOffer: z.boolean().default(false),
});
export type FreshDemo = z.infer<typeof freshDemoSchema>;
