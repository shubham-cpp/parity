import { readFileSync } from 'node:fs';

import { juniperStreetBakery } from '@parity/carriers';
import { policySchema } from '@parity/contracts';
import type { Failure } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import type { ItemId } from '@parity/coverage';
import { extractFrom, readPdfPages } from '@parity/reading';
import { describe, expect, it } from 'vitest';

import { documents } from './documents.js';
import { samples } from './index.js';
import type { Sample } from './index.js';
import { renderSample } from './render.js';
import { count, judge, outcomes } from './score.js';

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
  const judged = async ({ recording, pdf, answers }: Sample) => {
    const extracted = extractFrom(recording.output, await readPdfPages(pdf));
    if (!extracted) throw new Error('The recorded output is not valid');
    return judge(extracted, answers);
  };

  it.for(samples.map((sample) => [sample.id, sample] as const))(
    '%s: belongs to this PDF',
    async ([, sample]) => {
      expect(sample.recording.sha256).toBe(sample.sha256);
      expect(await judged(sample)).toHaveLength(itemIds.length);
    },
  );

  // The numbers in docs/decisions/ai-reading.md. A change to the check must not move them unseen.
  it.for([
    ['tidy', { 'read right': 202, 'rightly unknown': 13, 'wrong, shown': 1 }],
    ['realistic', { 'read right': 31, 'right, refused': 2, 'rightly unknown': 3 }],
  ] as const)('%s samples: the result is the one we publish', async ([kind, expected]) => {
    const group = samples.filter((sample) => sample.kind === kind);
    const none = Object.fromEntries(outcomes.map((outcome) => [outcome, 0]));
    const all = (await Promise.all(group.map(judged))).flat();
    expect(count(all)).toEqual({ ...none, ...expected });
  });
});

describe('mistakes that a model could make', () => {
  const read = async (id: string) => {
    const extracted = extractFrom(handWritten(id), await readPdfPages(sampleOf(id).pdf));
    if (!extracted) throw new Error('The fixture is not valid');
    return extracted;
  };

  it.for<[string, Partial<Record<ItemId, Failure>>]>([
    [
      'juniper-street-bakery',
      {
        water_backup: 'wrong_item',
        employee_dishonesty: 'wrong_page',
        off_premises_property: 'not_found',
      },
    ],
    ['corner-lantern-cafe', { spoilage: 'not_supported', water_backup: 'wrong_item' }],
    ['marigold-florist', { business_income: 'not_supported' }],
    ['brass-kettle-diner', { business_income_waiting_period: 'not_supported' }],
    ['hollybrook-dental', { medical_expenses: 'no_source' }],
    ['little-otter-daycare', { hired_non_owned_auto: 'not_supported' }],
    ['copperfield-pizza', { damage_to_rented_premises: 'wrong_page' }],
  ])('%s: false quotes are refused', async ([id, expected]) => {
    const extracted = await read(id);
    for (const [itemId, failure] of Object.entries(expected)) {
      expect([itemId, extracted[itemId as ItemId].failure]).toEqual([itemId, failure]);
    }
  });

  // Their quotes are real, so code cannot refuse them. The notes have to lead a person to the problem.
  it.for<[string, ItemId]>([
    ['tidewell-yoga', 'contents'],
    ['tidewell-yoga', 'cyber'],
    ['pennant-cycle-repair', 'water_backup'],
    ['pennant-cycle-repair', 'cyber'],
    ['sunday-press-printshop', 'medical_expenses'],
    ['little-otter-daycare', 'spoilage'],
  ])('%s, %s: a doubtful value has a note', async ([id, itemId]) => {
    const { failure, extra, mentions } = (await read(id))[itemId];
    expect(failure).toBeNull();
    expect(extra.length + mentions.length).toBeGreaterThan(0);
  });
});
