import { catalogue, itemIds, materialities, results } from '@parity/coverage';
import type { CoverageItem, Finding, ItemId, Policy, Value } from '@parity/coverage';
import { z } from 'zod';

import { maxCents } from './answers.js';
import { nonEmpty } from './non-empty.js';

/** The most that a policy can state. Far above any real one, so more is a mistake. */
export const maxStated = {
  money: maxCents,
  months: 120,
  hours: 8_760, // a year
} as const;

function statedSchema(item: CoverageItem): z.ZodType {
  switch (item.type) {
    case 'money':
      // A limit of nothing is `not_included`. A deductible of nothing is a real, stated value.
      return z
        .int()
        .min(item.better === 'lower' ? 0 : 1)
        .max(maxStated.money);
    case 'months':
      return z.int().positive().max(maxStated.months);
    case 'hours':
      return z.int().nonnegative().max(maxStated.hours);
    case 'choice':
      return z.enum(item.worstToBest.map(({ value }) => value));
    case 'included':
      return z.literal(true);
  }
}

// SAFETY: the catalogue decides both the type and the schema, and the cast is where the two are joined.
const valueSchema = <I extends ItemId>(itemId: I) =>
  z.discriminatedUnion('status', [
    z.strictObject({ status: z.literal('stated'), value: statedSchema(catalogue[itemId]) }),
    z.strictObject({ status: z.literal('not_included') }),
    z.strictObject({ status: z.literal('unknown') }),
  ]) as z.ZodType<Value<I>>;

export const itemIdSchema = z.enum(itemIds);

/** A value of any item, for showing only: it does not check that the value fits an item. */
// SAFETY: it checks the shape of a value, which is all that showing a value needs.
export const anyValueSchema = z.union([
  z.strictObject({
    status: z.literal('stated'),
    value: z.union([z.number(), z.string(), z.literal(true)]),
  }),
  z.strictObject({ status: z.literal('not_included') }),
  z.strictObject({ status: z.literal('unknown') }),
]) as z.ZodType<Value>;

/** A value for every catalogue item. A missing item is an error, not `not_included`. */
export const policySchema = z.strictObject(
  // SAFETY: there is one entry for every catalogue item, and `valueSchema` gives each its own type.
  Object.fromEntries(itemIds.map((itemId) => [itemId, valueSchema(itemId)])) as {
    [I in ItemId]: z.ZodType<Value<I>>;
  },
) satisfies z.ZodType<Policy>;

const findingSchemas = itemIds.map((itemId) =>
  z.object({
    itemId: z.literal(itemId),
    result: z.enum(results),
    materiality: z.enum(materialities),
    reason: z.string(),
    current: valueSchema(itemId),
    quote: valueSchema(itemId),
  }),
);

export const findingSchema = z.discriminatedUnion(
  'itemId',
  nonEmpty(findingSchemas),
) satisfies z.ZodType<Finding>;
