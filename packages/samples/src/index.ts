import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Policy } from '@parity/coverage';
import { documents, insurers } from './documents.js';
import { recordingSchema, type Recording } from './recording.js';

export type { Recording } from './recording.js';

export interface Sample {
  id: string;
  insured: string;
  insurer: string;
  about: string;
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
    return { id, insured, insurer, about, pdf, sha256: sha256(pdf), answers, recording };
  },
);
