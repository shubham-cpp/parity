import { Injectable } from '@nestjs/common';
import { readPdfPages } from '@parity/reading';
import type { Sample } from '@parity/samples';

import { ApiException } from '../http/api.exception.js';

/** One that is read and one that waits. More would wait longer than a visitor does. */
const UPLOADS_AT_ONCE = 2;

/**
 * The text of PDFs. They are opened one at a time, because a crafted file can take several hundred
 * megabytes, and several of those at once would stop the server.
 */
@Injectable()
export class PageText {
  private readonly samples = new Map<string, Promise<string[]>>();
  private last: Promise<unknown> = Promise.resolve();
  private uploads = 0;

  /** A sample never changes, so it is opened once. */
  ofSample({ id, pdf }: Sample): Promise<string[]> {
    const known = this.samples.get(id);
    if (known) return known;
    const pages = this.afterOthers(pdf);
    this.samples.set(id, pages);
    pages.catch(() => this.samples.delete(id)); // so that the next visitor tries again
    return pages;
  }

  /** `beforeOpening` runs once there is room, so that a busy reply costs the visitor nothing. */
  async ofUpload(pdf: Uint8Array, beforeOpening: () => Promise<void>): Promise<string[]> {
    if (this.uploads >= UPLOADS_AT_ONCE) {
      throw new ApiException(
        503,
        'READER_BUSY',
        'Other PDFs are being opened right now. Please try again in a few seconds.',
      );
    }
    this.uploads++;
    try {
      await beforeOpening();
      return await this.afterOthers(pdf);
    } finally {
      this.uploads--;
    }
  }

  private afterOthers(pdf: Uint8Array): Promise<string[]> {
    const pages = this.last.then(() => readPdfPages(pdf));
    this.last = pages.catch(() => undefined);
    return pages;
  }
}
