import { readPdfPages } from '@parity/reading';
import { samples } from '@parity/samples';
import type { Sample } from '@parity/samples';
import { beforeEach, expect, it, vi } from 'vitest';

import { PageText } from '../src/policies/page-text.js';

vi.mock('@parity/reading', () => ({ readPdfPages: vi.fn() }));
const open = vi.mocked(readPdfPages);
beforeEach(() => {
  open.mockReset();
  allow.mockClear();
});

const [first, second] = samples as [Sample, Sample];
const pdf = new Uint8Array();
const allow = vi.fn(() => Promise.resolve());

it('opens a sample once, however many visitors choose it', async () => {
  open.mockResolvedValue(['Policy']);
  const pageText = new PageText();
  const texts = await Promise.all(Array.from({ length: 30 }, () => pageText.ofSample(first)));
  expect(texts.every(([page]) => page === 'Policy')).toBe(true);
  await pageText.ofSample(second);
  expect(open).toHaveBeenCalledTimes(2);
});

it('opens a sample again after that failed', async () => {
  open.mockRejectedValueOnce(new Error('no memory')).mockResolvedValue(['Policy']);
  const pageText = new PageText();
  await expect(pageText.ofSample(first)).rejects.toThrow('no memory');
  const again = await pageText.ofSample(first);
  expect(again).toEqual(['Policy']);
});

it('opens one PDF at a time, and says so when too many wait', async () => {
  let now = 0;
  let most = 0;
  open.mockImplementation(async () => {
    most = Math.max(most, ++now);
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    now--;
    return ['Policy'];
  });
  const pageText = new PageText();
  const texts = [
    pageText.ofUpload(pdf, allow),
    pageText.ofSample(first),
    pageText.ofUpload(pdf, allow),
  ];
  await expect(pageText.ofUpload(pdf, allow)).rejects.toMatchObject({ code: 'READER_BUSY' });
  await Promise.all(texts);
  expect(most).toBe(1);
  expect(allow).toHaveBeenCalledTimes(2); // not for the one that was told to wait
  expect(await pageText.ofUpload(pdf, allow)).toEqual(['Policy']);
});
