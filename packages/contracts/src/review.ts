import { hasText, itemIds, type ItemId, type Review, type Signature } from '@parity/coverage';
import { z } from 'zod';
import { policySchema } from './coverage.js';

const { shape } = policySchema;

/** Values an agent got from a carrier that its quote left out, for any of the items. */
export const suppliedValuesSchema = policySchema.partial();

const textSchema = (max: number) =>
  z.string().trim().max(max).refine(hasText, 'Enter at least one letter or number');

const acceptanceSchema = <I extends ItemId>(itemId: I) =>
  z.strictObject({
    reason: textSchema(500),
    current: shape[itemId],
    quote: shape[itemId],
  });

/** The losses a client is asked to accept, by item. */
export const acceptancesSchema = z
  .strictObject(
    Object.fromEntries(itemIds.map((itemId) => [itemId, acceptanceSchema(itemId)])) as {
      [I in ItemId]: ReturnType<typeof acceptanceSchema<I>>;
    },
  )
  .partial() satisfies z.ZodType<Review['accepted']>;

export const signatureSchema = z.strictObject({
  name: textSchema(100),
  fingerprint: z.string().min(1).max(100_000),
  /** A list, never one string: `'spoilage_deductible'.includes('spoilage')` is true. */
  acknowledged: z.array(z.enum(itemIds)).max(itemIds.length),
}) satisfies z.ZodType<Signature>;
