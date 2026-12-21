import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import type { Policy } from '@parity/coverage';

import { documents, insurers } from './documents.js';
import { recordingSchema } from './recording.js';
import type { Recording } from './recording.js';

export type { Recording } from './recording.js';

export interface Sample {
  id: string;
  insured: string;
  insurer: string;
  about: string;
  /** Tidy samples are made from the answers with our own labels. Realistic ones are written by hand. */
  kind: 'tidy' | 'realistic';
  pdf: Buffer;
  sha256: string;
  answers: Policy;
  recording: Recording;
}

export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** Read once at startup, so a deployment without these files fails at once and not for a visitor. */
export const samples: readonly Sample[] = documents.map(
  ({ id, insured, layout, about, answers }) => {
    const pdf = readFileSync(new URL(`../pdfs/${id}.pdf`, import.meta.url));
    const recording = recordingSchema.parse(
      JSON.parse(readFileSync(new URL(`../recordings/${id}.json`, import.meta.url), 'utf8')),
    );
    const insurer = insurers[layout];
    const kind = layout === 'declarations' ? 'realistic' : 'tidy';
    return { id, insured, insurer, about, kind, pdf, sha256: sha256(pdf), answers, recording };
  },
);

/** The sample that the demo is built around. It has example answers in `@parity/carriers`. */
export const bakerySample = sampleOf('juniper-street-bakery');

function sampleOf(wanted: string): Sample {
  const sample = samples.find(({ id }) => id === wanted);
  if (!sample) throw new Error(`There is no sample ${wanted}`);
  return sample;
}
