import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

// Vitest can load TypeScript sources, so ask plain Node, which is what runs the built server.
it('can load the shared packages the way the built server does', () => {
  const script = `
    import { policySchema } from '@parity/contracts';
    import { compare } from '@parity/coverage';
    import { carriers, juniperStreetBakery, merge, quoteAll } from '@parity/carriers';
    const { answers, currentPolicy } = juniperStreetBakery;
    const [first] = quoteAll(carriers, merge(carriers, answers));
    console.log(compare(policySchema.parse(currentPolicy), first.cover, {}).length);
  `;
  const output = execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: resolve(import.meta.dirname, '..'),
    encoding: 'utf8',
  });
  expect(output.trim()).toBe('18');
});
