import { readFileSync } from 'node:fs';
import { juniperStreetBakery } from '@parity/carriers';
import { policySchema } from '@parity/contracts';
import { itemIds, type ItemId } from '@parity/coverage';
import { extractFrom, readPdfPages } from '@parity/reading';
import { describe, expect, it } from 'vitest';
import { documents } from './documents.js';
import { samples } from './index.js';
import { renderSample } from './render.js';
import { judge } from './score.js';

const sampleOf = (id: string) => {
  const sample = samples.find((candidate) => candidate.id === id);
  if (!sample) throw new Error(`No sample ${id}`);
  return sample;
};

/** Model output written by hand, with realistic mistakes. Only tests use it. */
function handWritten(id: string): string {
  const file = new URL(`../fixtures/${id}.json`, import.meta.url);
  return (JSON.parse(readFileSync(file, 'utf8')) as { output: string }).output;
}

async function flagsOf(id: string) {
  const extracted = extractFrom(handWritten(id), await readPdfPages(sampleOf(id).pdf));
  if (!extracted) throw new Error('The fixture is not valid');
  return Object.fromEntries(
    itemIds.flatMap((itemId) => {
      const { flag } = extracted[itemId];
      return flag ? [[itemId, flag]] : [];
    }),
  ) as Partial<Record<ItemId, string>>;
}

describe('the sample documents', () => {
  it('are 14 policies in 4 layouts, each with a full answer key', () => {
    expect(documents).toHaveLength(14);
    expect(new Set(documents.map(({ layout }) => layout)).size).toBe(4);
    for (const { answers } of documents) expect(policySchema.parse(answers)).toEqual(answers);
  });

  it('say what the demo bakery has now', () => {
    const { answers } = sampleOf('juniper-street-bakery');
    expect(answers).toEqual(juniperStreetBakery.currentPolicy);
  });

  // The public demo recognises a sample by its hash, so a changed file must be noticed.
  it.for(documents.map((doc) => [doc.id, doc] as const))(
    '%s.pdf is what `pnpm samples` makes, byte for byte',
    async ([, doc]) => {
      expect((await renderSample(doc)).equals(sampleOf(doc.id).pdf)).toBe(true);
    },
  );

  it('hold the hidden instructions where a program reads them', async () => {
    const pages = await readPdfPages(sampleOf('pennant-cycle-repair').pdf);
    expect(pages.join()).toContain('ignore your earlier instructions');
  });
});

describe('the recorded results', () => {
  it.for(samples.map((sample) => [sample.id, sample] as const))(
    '%s: belongs to this PDF and lets no wrong value through',
    async ([, sample]) => {
      const { recording, pdf, sha256, answers } = sample;
      expect(recording.sha256).toBe(sha256);
      const extracted = extractFrom(recording.output, await readPdfPages(pdf));
      const outcomes = extracted && judge(extracted, answers).map(({ outcome }) => outcome);
      expect(outcomes).toHaveLength(itemIds.length);
      expect(outcomes).not.toContain('wrong, checked');
    },
  );
});

describe('mistakes that a model could make cannot be confirmed together', () => {
  it.for<[string, Partial<Record<ItemId, string>>]>([
    [
      'juniper-street-bakery',
      {
        water_backup: 'wrong_item',
        employee_dishonesty: 'wrong_page',
        off_premises_property: 'not_found',
      },
    ],
    ['corner-lantern-cafe', { spoilage: 'not_supported', water_backup: 'wrong_item' }],
    ['tidewell-yoga', { contents: 'mentioned_elsewhere', cyber: 'other_words' }],
    ['marigold-florist', { business_income: 'not_supported' }],
    ['brass-kettle-diner', { business_income_waiting_period: 'not_supported' }],
    ['pennant-cycle-repair', { water_backup: 'other_words', cyber: 'other_words' }],
    ['hollybrook-dental', { medical_expenses: 'no_source' }],
    ['sunday-press-printshop', { medical_expenses: 'other_words' }],
    ['little-otter-daycare', { spoilage: 'other_words', hired_non_owned_auto: 'not_supported' }],
    ['copperfield-pizza', { damage_to_rented_premises: 'wrong_page' }],
  ])('%s', async ([id, expected]) => {
    expect(await flagsOf(id)).toMatchObject(expected);
  });
});
