// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { carriers } from '@parity/carriers';
import { catalogue, explanations, itemIds, labelOf } from '@parity/coverage';
import { expect, it } from 'vitest';

const assets = new URL('./dist/assets/', import.meta.url);

/** Turborepo builds the app before it runs the tests. */
it('ships no carrier, question or rule of a carrier to the browser', () => {
  expect(existsSync(assets), 'run `pnpm build` first').toBe(true);
  const files = readdirSync(assets).filter((name) => name.endsWith('.js'));
  const bundle = files.map((name) => readFileSync(new URL(name, assets), 'utf8')).join('\n');
  // Proof that this looks at the right files.
  expect(bundle).toContain('See the quotes');

  const secrets = carriers.flatMap(({ id, name, questions, declines, endorsements, rating }) => [
    id,
    name,
    ...questions.flatMap(({ ask }) => [ask.text, ask.clientText]),
    ...questions.map(({ ask }) => ask.id).filter((question) => question.includes('_')),
    ...declines.map(({ reason }) => reason),
    ...endorsements.flatMap((endorsement) => [endorsement.id, endorsement.label]),
    ...[...rating.perThousand, ...rating.adjustments].map(({ label }) => label),
  ]);
  // The names of the coverages themselves are not a carrier's.
  const labels = new Set(itemIds.map(labelOf));
  expect(secrets.length).toBeGreaterThan(50);
  expect(secrets.filter((secret) => !labels.has(secret) && bundle.includes(secret))).toEqual([]);
});

it('loads nothing for the client that was made for the agent', () => {
  const page = readFileSync(new URL('../offer.html', assets), 'utf8');
  const scripts = [...page.matchAll(/assets\/([\w-]+\.js)/g)].map(([, name = '']) => name);
  const code = scripts.map((name) => readFileSync(new URL(name, assets), 'utf8'));
  const all = code.join('\n');
  expect(all).toContain('You sent it back'); // the right files
  expect(all).not.toMatch(/import\(/); // and all of them
  for (const agents of ['ant-btn', 'ZodError', 'Pay and bind (demo)', 'See the quotes']) {
    expect(all).not.toContain(agents);
  }
  // What an item is comes with the offer, as it was worded when it was sent.
  for (const itemId of itemIds) {
    const explanation = explanations[itemId];
    // Some are the same in the catalogue, whose order the page needs.
    if (catalogue[itemId].explanation !== explanation) expect(all).not.toContain(explanation);
  }
  const size = code.reduce((sum, text) => sum + gzipSync(text).length, 0);
  // Almost all of it is React. React Compiler adds about 5 kB of memoization.
  expect(size).toBeLessThan(86_000);
});
