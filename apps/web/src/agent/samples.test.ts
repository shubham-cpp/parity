import type { PolicyItems } from '@parity/contracts';
import { itemIds, isSameValue } from '@parity/coverage';
import type { ItemId } from '@parity/coverage';
// @vitest-environment node
import { extractFrom, readPdfPages } from '@parity/reading';
import { samples } from '@parity/samples';
import { expect, it } from 'vitest';

import { groupsOf } from './written-same';

/** What needs a closer look, as it was recorded. The rest is written the same way. */
const closerIn: Record<string, ItemId[]> = {
  'juniper-street-bakery': ['equipment_breakdown', 'cyber'],
  'corner-lantern-cafe': ['equipment_breakdown'],
  'fernhollow-books': [
    'hired_non_owned_auto',
    'business_income_waiting_period',
    'spoilage',
    'spoilage_deductible',
    'equipment_breakdown',
    'water_backup',
    'cyber',
  ],
  'tidewell-yoga': ['contents', 'spoilage', 'spoilage_deductible', 'equipment_breakdown', 'cyber'],
  'marigold-florist': ['equipment_breakdown'],
  'brass-kettle-diner': [
    'business_income',
    'business_income_waiting_period',
    'equipment_breakdown',
    'cyber',
  ],
  'quarry-lane-hardware': [
    'hired_non_owned_auto',
    'off_premises_property',
    'spoilage',
    'spoilage_deductible',
    'equipment_breakdown',
    'water_backup',
    'cyber',
  ],
  'pennant-cycle-repair': [
    'spoilage',
    'spoilage_deductible',
    'equipment_breakdown',
    'water_backup',
    'cyber',
  ],
  'hollybrook-dental': ['equipment_breakdown'],
  'sunday-press-printshop': [
    'medical_expenses',
    'spoilage',
    'spoilage_deductible',
    'equipment_breakdown',
    'employee_dishonesty',
    'cyber',
  ],
  'little-otter-daycare': [
    'hired_non_owned_auto',
    'spoilage',
    'spoilage_deductible',
    'equipment_breakdown',
    'employee_dishonesty',
    'cyber',
  ],
  'copperfield-pizza': [
    'each_occurrence',
    'general_aggregate',
    'business_income',
    'business_income_waiting_period',
    'equipment_breakdown',
    'employee_dishonesty',
  ],
  'harbor-thistle-grill': ['valuation', 'equipment_breakdown', 'water_backup', 'cyber'],
  'wren-and-alder-studio': [
    'damage_to_rented_premises',
    'hired_non_owned_auto',
    'valuation',
    'property_deductible',
    'business_income_waiting_period',
    'spoilage',
    'spoilage_deductible',
    'equipment_breakdown',
    'water_backup',
    'cyber',
  ],
};

/** The recorded reading is wrong here, or an endorsement or a condition can change the value. */
const mustBeCloser: [string, ItemId][] = [
  ['little-otter-daycare', 'spoilage'],
  ['tidewell-yoga', 'contents'],
  ['tidewell-yoga', 'cyber'],
  ['harbor-thistle-grill', 'water_backup'],
  ['harbor-thistle-grill', 'cyber'],
  ['wren-and-alder-studio', 'damage_to_rented_premises'],
  ['wren-and-alder-studio', 'valuation'],
];

it.for(mustBeCloser)('never calls calm what is wrong or changed: %s, %s', ([id, itemId]) => {
  expect(closerIn[id]).toContain(itemId);
});

it.for(samples.map((sample) => [sample.id, sample] as const))('%s', async ([id, sample]) => {
  const pages = await readPdfPages(sample.pdf);
  const items = extractFrom(sample.recording.output, pages);
  if (!items) throw new Error('The recording is not valid');
  const { closer } = groupsOf({ pages, items: items as PolicyItems });
  for (const itemId of itemIds) {
    if (!isSameValue(items[itemId].value, sample.answers[itemId])) expect(closer).toContain(itemId);
  }
  expect(closer).toEqual(closerIn[id]);
});
