import { useCallback, useRef } from 'react';

/**
 * Runs an action only while no other one runs, and says whether it was done. This is for what must
 * not happen twice: a second quick click comes before React can disable the button. An action shows
 * its own errors.
 */
export function useOneAtATime() {
  const isRunning = useRef(false);
  return useCallback(async (action: () => Promise<unknown>): Promise<boolean> => {
    if (isRunning.current) return false;
    isRunning.current = true;
    // A chain, not try and finally, which React Compiler cannot compile yet. The action starts at
    // once, and one that throws before it returns its promise counts as failed.
    const isDone = await new Promise<unknown>((resolve) => {
      resolve(action());
    }).then(
      () => true,
      () => false,
    );
    isRunning.current = false;
    return isDone;
  }, []);
}
