import { parentPort, workerData } from 'node:worker_threads';

import { getDocumentProxy } from 'unpdf';
import { z } from 'zod';

export const problems = ['encrypted', 'corrupt', 'too_many_pages', 'too_much_text'] as const;

const pdfJobSchema = z.object({
  pdf: z.instanceof(Uint8Array),
  maxPages: z.number(),
  maxCharacters: z.number(),
});
export type PdfJob = z.infer<typeof pdfJobSchema>;
export type PdfReply = { pages: string[] } | { problem: (typeof problems)[number] };

/**
 * This file runs as a worker and is also imported by `pdf.ts`. The import makes sure that hosting
 * tools, which follow imports, keep the file and unpdf in the deployment.
 */
export const workerFile = new URL(import.meta.url);

// Only `pdf.ts` starts this file, with the job as `pdfJob`.
const job = z.object({ pdfJob: pdfJobSchema }).safeParse(workerData).data?.pdfJob;
if (parentPort && job) parentPort.postMessage(await readPages(job));

async function readPages({ pdf, maxPages, maxCharacters }: PdfJob): Promise<PdfReply> {
  try {
    // No messages from PDF.js: they can quote the document.
    const document = await getDocumentProxy(pdf, { verbosity: 0 });
    if (document.numPages > maxPages) return { problem: 'too_many_pages' };
    const pages: string[] = [];
    let characters = 0;
    for (let number = 1; number <= document.numPages; number++) {
      const { items } = await (await document.getPage(number)).getTextContent();
      const text = items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : ''))
        .join('');
      characters += text.length;
      if (characters > maxCharacters) return { problem: 'too_much_text' };
      pages.push(text);
    }
    return { pages };
  } catch (error) {
    const encrypted = error instanceof Error && error.name === 'PasswordException';
    return { problem: encrypted ? 'encrypted' : 'corrupt' };
  }
}
