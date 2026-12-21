import { policySchema } from '@parity/contracts';
import { catalogue, itemIds } from '@parity/coverage';
import type { CoverageItem, ItemId, Value } from '@parity/coverage';
import { z } from 'zod';

/** What the model says about one item, before any check. */
export interface Claim {
  /** Null when the model gave a value that does not fit the item. */
  value: Value | null;
  page: number | null;
  quote: string | null;
}
export type Claims = Record<ItemId, Claim>;

const statuses = ['stated', 'not_included', 'unknown'] as const;

const outputSchema = z.object({
  items: z.array(
    z.object({
      item: z.enum(itemIds),
      status: z.enum(statuses),
      value: z.string().nullable(),
      page: z.number().int().nullable(),
      quote: z.string().max(2_000).nullable(),
    }),
  ),
});

/**
 * The same shape for the model. Written by hand, because strict schemas want every property
 * required, no other properties and no bounds on lists. A list is smaller than one property per
 * item; `parseClaims` checks that each item is there once.
 */
export const outputJsonSchema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          item: { type: 'string', enum: itemIds },
          status: { type: 'string', enum: statuses },
          value: { type: ['string', 'null'], description: 'Only when the status is stated.' },
          page: { type: ['integer', 'null'], description: 'The page the quote is on.' },
          quote: { type: ['string', 'null'], description: 'Copied exactly from that page.' },
        },
        required: ['item', 'status', 'value', 'page', 'quote'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

/** Null when the output is not what was asked for. The text itself is never put in an error. */
export function parseClaims(output: string): Claims | null {
  let json: unknown;
  try {
    json = JSON.parse(output);
  } catch {
    return null;
  }
  const result = outputSchema.safeParse(json);
  if (!result.success) return null;
  const { items } = result.data;
  const byId = new Map(items.map((item) => [item.item, item]));
  if (items.length !== itemIds.length || byId.size !== itemIds.length) return null;

  const claims = Object.fromEntries(
    items.map(({ item, status, value, page, quote }): [ItemId, Claim] => [
      item,
      { page, quote, value: status === 'stated' ? parseValue(item, value ?? '') : { status } },
    ]),
  );
  return hasEveryItem(claims) ? claims : null;
}

/** The checks above already make this true. It tells the types so. */
function hasEveryItem(claims: Partial<Record<string, Claim>>): claims is Claims {
  return itemIds.every((itemId) => claims[itemId] !== undefined);
}

/** The model writes dollars, as the policy does. Code turns them into cents. */
function parseValue(itemId: ItemId, text: string): Value | null {
  const item: CoverageItem = catalogue[itemId];
  const trimmed = text.trim();
  let value: unknown = trimmed;
  if (item.type === 'included') value = trimmed === 'included';
  if (item.type === 'money' && /^\$?[\d,]+(\.\d\d)?$/.test(trimmed)) {
    value = Math.round(Number(trimmed.replaceAll(/[$,]/g, '')) * 100);
  }
  if ((item.type === 'months' || item.type === 'hours') && /^\d+$/.test(trimmed)) {
    value = Number(trimmed);
  }
  const result = policySchema.shape[itemId].safeParse({ status: 'stated', value });
  return result.success ? result.data : null;
}
