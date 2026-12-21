// `pnpm samples`: writes the sample PDFs from documents.ts.
import { writeFile } from 'node:fs/promises';

import { documents } from './documents.js';
import { renderSample } from './render.js';

for (const doc of documents) {
  const pdf = await renderSample(doc);
  await writeFile(new URL(`../pdfs/${doc.id}.pdf`, import.meta.url), pdf);
  console.log(`${doc.id}.pdf ${pdf.length} bytes`);
}
