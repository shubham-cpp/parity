// @vitest-environment node
import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { example, policyWords } from './src/example';

const recording = new URL(
  '../../packages/samples/recordings/juniper-street-bakery.json',
  import.meta.url,
);

it('shows only words that stand in the bakery’s policy', () => {
  const { output } = JSON.parse(readFileSync(recording, 'utf8')) as { output: string };
  const { items } = JSON.parse(output) as { items: { page: number; quote: string }[] };
  const quotes = items.map(({ quote, page }) => `${quote}, page ${page}`);
  expect(quotes).toContain(`${policyWords.text}, page ${policyWords.page}`);
  expect(example.items).toHaveLength(3);
  for (const { label, today } of example.items) {
    expect(quotes).toContain(`${label} ${today}, page 2`);
  }
});
