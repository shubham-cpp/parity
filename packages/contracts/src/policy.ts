import { itemIds, type ItemId, type Policy, type Value } from '@parity/coverage';
import { z } from 'zod';
import { policySchema } from './coverage.js';

const { shape } = policySchema;

export const pdfLimits = { bytes: 2 * 1024 * 1024, pages: 15 } as const;

/** Why a value that was read could not be trusted. The value is then `unknown`. */
export const readingFlags = [
  'not_found', // the reading found nothing about this item
  'no_source', // the quote is not in the document
  'wrong_page', // the quote is on another page than the one given
  'wrong_item', // the quote does not name this item, or names another one too
  'several_values', // the quote holds more than one value, or says both yes and no
  'not_supported', // the quote does not hold the value
  'not_excluded', // "not covered" was claimed, and the quote does not say so
  'conflict', // another line of the document says something else
] as const;
export type ReadingFlag = (typeof readingFlags)[number];

/** Where a quote was found. `start` and `end` are positions in that page's text. */
const sourceSchema = z.strictObject({
  page: z.int().positive(),
  start: z.int().nonnegative(),
  end: z.int().positive(),
});
export type Source = z.infer<typeof sourceSchema>;

export interface ExtractedItem<I extends ItemId = ItemId> {
  /** The value after the source check. */
  value: Value<I>;
  flag: ReadingFlag | null;
  /** What was read when the check refused it. Shown to the agent, never used as a value. */
  claimed: Value<I> | null;
  source: Source | null;
}
export type Extracted = { [I in ItemId]: ExtractedItem<I> };

const perItem = <T>(build: (itemId: ItemId) => z.ZodType) =>
  z.strictObject(
    Object.fromEntries(itemIds.map((itemId) => [itemId, build(itemId)])),
  ) as unknown as z.ZodType<T>;

const extractedShape = (itemId: ItemId) => ({
  value: shape[itemId],
  flag: z.enum(readingFlags).nullable(),
  claimed: shape[itemId].nullable(),
  source: sourceSchema.nullable(),
});

export const extractedSchema = perItem<Extracted>((itemId) =>
  z.strictObject(extractedShape(itemId)),
);

/**
 * Items whose value passed the source check may be confirmed together. Every other item has to be
 * looked at by itself. The server enforces this; the web app uses it to show the right buttons.
 */
export const canConfirmTogether = ({ value, flag }: ExtractedItem): boolean =>
  flag === null && value.status !== 'unknown';

/** Where the values came from, so that a stored result is never shown as a live one. */
export const originSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('live'), model: z.string() }),
  z.strictObject({
    kind: z.literal('recorded'),
    /** Why there was no live reading. */
    because: z.enum(['no_key', 'workspace_limit', 'daily_limit', 'reader_failed']),
    /** `placeholder` was written by hand, and no model has read the document. */
    author: z.enum(['model', 'placeholder']),
    model: z.string().nullable(),
  }),
]);
export type Origin = z.infer<typeof originSchema>;

export type PolicyItems = {
  [I in ItemId]: ExtractedItem<I> & { confirmed: Value<I> | null };
};

/** `GET /policies/:id` */
export const policyViewSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  expiresAt: z.iso.datetime(),
  origin: originSchema,
  /** The text of each page. It is untrusted: show it as text, never as HTML. */
  pages: z.array(z.string()),
  items: perItem<PolicyItems>((itemId) =>
    z.strictObject({ ...extractedShape(itemId), confirmed: shape[itemId].nullable() }),
  ),
  /** The policy to compare. Null until the agent has confirmed every item. */
  confirmedPolicy: (policySchema as z.ZodType<Policy>).nullable(),
});
export type PolicyView = z.infer<typeof policyViewSchema>;

const confirmedItemSchemas = itemIds.map((itemId) =>
  z.strictObject({ itemId: z.literal(itemId), value: shape[itemId] }),
);

/** `PATCH /policies/:id`. One item at a time, or all those that passed the source check. */
export const confirmRequestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('confirm_checked') }),
  z.strictObject({
    action: z.literal('confirm_item'),
    item: z.discriminatedUnion(
      'itemId',
      confirmedItemSchemas as [
        (typeof confirmedItemSchemas)[number],
        ...typeof confirmedItemSchemas,
      ],
    ),
  }),
]);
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
