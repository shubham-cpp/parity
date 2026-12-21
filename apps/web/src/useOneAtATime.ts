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
    try {
      await action();
      return true;
    } catch {
      return false;
    } finally {
      isRunning.current = false;
    }
  }, []);
}
