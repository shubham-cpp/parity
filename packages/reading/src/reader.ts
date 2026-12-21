import type { Extracted } from '@parity/contracts';

import { parseClaims } from './claims.js';
import { checkSources } from './source-check.js';

/** A model that reads page texts and returns its output unchanged. */
export interface PolicyReader {
  model: string;
  read(pages: readonly string[]): Promise<string>;
}

/** The reading failed. The message is safe to log: it never holds policy text. */
export class ReaderError extends Error {}

/** Asks once more if the output is not valid. A refused or timed-out request is not repeated. */
export async function readPolicy(
  reader: PolicyReader,
  pages: readonly string[],
): Promise<{ output: string; extracted: Extracted }> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const output = await reader.read(pages);
    const extracted = extractFrom(output, pages);
    if (extracted) return { output, extracted };
  }
  throw new ReaderError('The model gave invalid output twice');
}

/** Parses and checks raw model output, live or recorded. Null when the output is not valid. */
export function extractFrom(output: string, pages: readonly string[]): Extracted | null {
  const claims = parseClaims(output);
  return claims && checkSources(claims, pages);
}
