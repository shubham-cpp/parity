import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Worker as RealWorker, WorkerOptions } from 'node:worker_threads';
import { deflateSync } from 'node:zlib';

import PDFDocument from 'pdfkit';
import { describe, expect, it, vi } from 'vitest';

import { assertPdfFile, PdfError, readPdfPages } from './pdf.js';

/** The real worker, which also remembers how it was started. */
const started = vi.hoisted(() => [] as { options: WorkerOptions; threadId: number }[]);
vi.mock('node:worker_threads', async (importOriginal) => {
  const original = await importOriginal<{ Worker: typeof RealWorker }>();
  class Worker extends original.Worker {
    constructor(
      file: URL,
      readonly options: WorkerOptions,
    ) {
      super(file, options);
      started.push(this);
    }
  }
  return { ...original, Worker };
});

type Doc = InstanceType<typeof PDFDocument>;

async function makePdf(draw: (doc: Doc) => void, options: object = {}): Promise<Buffer> {
  const doc = new PDFDocument(options);
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  draw(doc);
  doc.end();
  await once(doc, 'end');
  return Buffer.concat(chunks);
}

const problemOf = async (pdf: Uint8Array, timeoutMs?: number) => {
  const error: unknown = await readPdfPages(pdf, timeoutMs).catch((error_: unknown) => error_);
  return error instanceof PdfError ? error.problem : error;
};

/** A small file whose one page expands to far more drawing commands than anyone can read. */
function bomb(megabytes: number): Buffer {
  const content = deflateSync(Buffer.alloc(megabytes * 1024 * 1024, 'BT (a) Tj ET '));
  const head = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]/Contents 4 0 R>>endobj
4 0 obj<</Filter/FlateDecode/Length ${content.length}>>stream\n`;
  const tail = '\nendstream endobj\ntrailer<</Root 1 0 R>>';
  return Buffer.concat([Buffer.from(head), content, Buffer.from(tail)]);
}

describe('readPdfPages', () => {
  it('returns the text of each page, with its lines', async () => {
    const pdf = await makePdf((doc) => {
      doc.text('Spoilage   $50,000').text('Water backup $25,000');
      doc.addPage().text('Conditions');
    });
    expect(await readPdfPages(pdf)).toEqual([
      'Spoilage $50,000\nWater backup $25,000',
      'Conditions',
    ]);
  });

  it('leaves the bytes usable, so that they can be hashed afterwards', async () => {
    const pdf = new Uint8Array(await makePdf((doc) => doc.text('Policy')));
    await readPdfPages(pdf);
    expect(pdf.length).toBeGreaterThan(0);
  });

  it('refuses a file that only has the name of a PDF', () => {
    expect(() => {
      assertPdfFile(Buffer.from('<html>%PDF-1.7'));
    }).toThrow(/not_pdf/);
  });

  it('refuses a file over 2 MB', () => {
    const pdf = Buffer.concat([Buffer.from('%PDF-1.7'), Buffer.alloc(2 * 1024 * 1024)]);
    expect(() => {
      assertPdfFile(pdf);
    }).toThrow(/too_large/);
  });

  it('explains what is wrong with a PDF', async () => {
    const encrypted = await makePdf((doc) => doc.text('Secret'), { userPassword: 'x' });
    const drawing = await makePdf((doc) => doc.rect(10, 10, 100, 100).fill());
    const long = await makePdf((doc) => {
      for (let page = 2; page <= 16; page++) doc.addPage();
    });
    const whole = await makePdf((doc) => doc.text('Policy'));
    expect(
      await Promise.all([
        problemOf(encrypted),
        problemOf(drawing),
        problemOf(long),
        problemOf(Buffer.from('%PDF-1.7 and then nonsense')),
        problemOf(whole.subarray(0, 60)),
      ]),
    ).toEqual(['encrypted', 'no_text', 'too_many_pages', 'corrupt', 'corrupt']);
  });

  it('refuses more text than 15 dense pages have', async () => {
    const line = 'word '.repeat(2_000);
    const pdf = await makePdf((doc) => {
      doc.fontSize(1);
      for (let count = 0; count < 16; count++) doc.text(line);
    });
    expect(await problemOf(pdf)).toBe('too_much_text');
  });

  it('gives the worker limited memory and none of our settings, and ends it', async () => {
    started.length = 0;
    await readPdfPages(await makePdf((doc) => doc.text('Policy')));
    expect(await problemOf(bomb(60), 300)).toBe('too_slow');
    expect(started).toHaveLength(2);
    for (const { options, threadId } of started) {
      expect(options.env).toEqual({});
      expect(options.resourceLimits?.maxOldGenerationSizeMb).toBe(256);
      expect(threadId).toBe(-1); // it has ended
    }
  });

  it('stops a PDF that takes too long, and the server keeps answering meanwhile', async () => {
    const pdf = bomb(60);
    expect(pdf.length).toBeLessThan(2 * 1024 * 1024);
    const reading = problemOf(pdf, 1_000);
    let ticks = 0;
    const ticking = (async () => {
      for (; ticks < 10; ticks++) await sleep(20);
    })();
    await Promise.race([ticking, reading]);
    expect(ticks).toBe(10);
    expect(await reading).toBe('too_slow');
  });
});
