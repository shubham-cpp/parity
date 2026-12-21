import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useOneAtATime } from './useOneAtATime';

it('does one action at a time, and takes the next one after it ended or failed', async () => {
  const { result } = renderHook(useOneAtATime);
  const runOne = result.current;
  let finish = () => {};
  const slow = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const first = runOne(slow);
  expect(await runOne(slow)).toBe(false);
  finish();
  expect(await first).toBe(true);
  expect(slow).toHaveBeenCalledTimes(1);

  expect(await runOne(() => Promise.reject(new Error('lost')))).toBe(false);
  expect(await runOne(() => Promise.resolve())).toBe(true);
});
