import { itemIds } from '@parity/coverage';
import type { ItemId } from '@parity/coverage';

interface Entry {
  item: string;
  status: string;
  value: string | null;
  page: number | null;
  quote: string | null;
}

export const stated = (value: string, quote: string, page = 1): Omit<Entry, 'item'> => ({
  status: 'stated',
  value,
  page,
  quote,
});

/** Model output in which every item is unknown, apart from the ones given. */
export const outputWith = (entries: Partial<Record<ItemId, Omit<Entry, 'item'>>>): string =>
  JSON.stringify({
    items: itemIds.map((item): Entry => ({
      item,
      status: 'unknown',
      value: null,
      page: null,
      quote: null,
      ...entries[item],
    })),
  });
