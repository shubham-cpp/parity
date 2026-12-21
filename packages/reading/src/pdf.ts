import { Worker } from 'node:worker_threads';

import { pdfLimits } from '@parity/contracts';

import { tidy } from './document.js';
import { workerFile } from './pdf-worker.js';
import type { PdfJob, PdfReply, problems } from './pdf-worker.js';

export type PdfProblem =
  | (typeof problems)[number]
  | 'not_pdf'
  | 'too_large'
  | 'no_text'
  | 'too_slow';

export class PdfError extends Error {
  constructor(readonly problem: PdfProblem) {
    super(`The PDF cannot be read: ${problem}`);
  }
}

const TIMEOUT_MS = 8_000;
const MEMORY_MB = 256;
/** About 15 very dense pages. It also bounds what one policy can take up in the database. */
const MAX_CHARACTERS = 150_000;

/** Checks that need no PDF parser. */
export function assertPdfFile(bytes: Uint8Array): void {
  if (bytes.length > pdfLimits.bytes) throw new PdfError('too_large');
  if (Buffer.from(bytes.subarray(0, 5)).toString('latin1') !== '%PDF-') {
    throw new PdfError('not_pdf');
  }
}

/**
 * The text of each page. Reading happens in a worker with its own time and memory limit, because a
 * hostile file can keep the parser busy, and a timer in the same thread would never get to run.
 */
export async function readPdfPages(bytes: Uint8Array, timeoutMs = TIMEOUT_MS): Promise<string[]> {
  assertPdfFile(bytes);
  const pdfJob: PdfJob = {
    pdf: new Uint8Array(bytes),
    maxPages: pdfLimits.pages,
    maxCharacters: MAX_CHARACTERS,
  };
  const reply = await runWorker(pdfJob, timeoutMs);
  if ('problem' in reply) throw new PdfError(reply.problem);
  const pages = reply.pages.map(tidy);
  if (!pages.some((page) => /[\p{L}\p{N}]/u.test(page))) throw new PdfError('no_text');
  return pages;
}

async function runWorker(pdfJob: PdfJob, timeoutMs: number): Promise<PdfReply> {
  const worker = new Worker(workerFile, {
    workerData: { pdfJob },
    resourceLimits: { maxOldGenerationSizeMb: MEMORY_MB },
    // The worker needs no settings, and the environment holds the API key and database password.
    env: {},
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    return await new Promise<PdfReply>((resolve, reject) => {
      timer = setTimeout(() => {
        reject(new PdfError('too_slow'));
      }, timeoutMs);
      worker.once('message', resolve);
      // Out of memory, or a crash inside the parser.
      worker.once('error', () => {
        reject(new PdfError('corrupt'));
      });
      worker.once('exit', () => {
        reject(new PdfError('corrupt'));
      });
    });
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}
