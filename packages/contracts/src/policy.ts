import { itemIds, type ItemId, type Policy, type Value } from '@parity/coverage';
import { z } from 'zod';
import { policySchema } from './coverage.js';

const { shape } = policySchema;

export const pdfLimits = { bytes: 2 * 1024 * 1024, pages: 15 } as const;

/** The quote is real, but the agent has to look at it. The value is filled in and not confirmed. */
const lookFlags = [
  'other_words', // the line says more than the item's name and one value
  'unclear_name', // the line does not name the item in full, e.g. only "Deductible"
  'unclear_layout', // the lines around it leave open what the value belongs to
  'mentioned_elsewhere', // another line of the document could change it
] as const;

/** Why a value that was read was refused. The value is then `unknown`. */
const failedFlags = [
  'not_found', // the reading found nothing about this item
  'no_source', // the quote is not in the document
  'wrong_page', // the quote is on another page than the one given
  'wrong_item', // the quote is not about this item
  'not_supported', // the quote does not hold the value
] as const;

export const readingFlags = [...lookFlags, ...failedFlags] as const;
export type ReadingFlag = (typeof readingFlags)[number];

export const isLook = (flag: ReadingFlag | null): boolean =>
  (lookFlags as readonly (string | null)[]).includes(flag);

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
  /** The other lines that could be about the item. */
  mentions: Source[];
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
  mentions: z.array(sourceSchema),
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
    model: z.string(),
  }),
]);
export type Origin = z.infer<typeof originSchema>;

/**
 * How a value was confirmed: with all that were checked, by itself as it was read, or as a value of
 * the agent's own.
 */
const confirmations = ['together', 'individually', 'corrected'] as const;

export interface Confirmed<I extends ItemId = ItemId> {
  value: Value<I>;
  how: (typeof confirmations)[number];
  /** When, by the server's clock. */
  at: string;
}
export type PolicyItems = {
  [I in ItemId]: ExtractedItem<I> & { confirmed: Confirmed<I> | null };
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
    z.strictObject({
      ...extractedShape(itemId),
      confirmed: z
        .strictObject({ value: shape[itemId], how: z.enum(confirmations), at: z.iso.datetime() })
        .nullable(),
    }),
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
