import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** The second press of a double click comes sooner than this. */
const DOUBLE_PRESS_MS = 400;

/**
 * After the form turned to another part, something else stands under the mouse. The second press of
 * a double click, or an impatient one, does nothing in `area` then. Returns what to call on a turn.
 * The keyboard needs none of this, because the focus shows what a key presses.
 */
export function useTurnGuard(area: RefObject<HTMLElement | null>) {
  const turnedAt = useRef(-Infinity);
  /** Whether the presses since the turn belong to the same double click, however slow it is. */
  const isSameSeries = useRef(false);
  useEffect(() => {
    const stop = (event: MouseEvent) => {
      if (event.detail === 0) return; // from a key
      if (event.detail === 1) isSameSeries.current = false;
      if (!isSameSeries.current && performance.now() - turnedAt.current >= DOUBLE_PRESS_MS) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const { current } = area;
    current?.addEventListener('mousedown', stop);
    // Not with React's handlers, because React hears of a chosen radio button in another way.
    current?.addEventListener('click', stop);
    return () => {
      current?.removeEventListener('mousedown', stop);
      current?.removeEventListener('click', stop);
    };
  }, [area]);
  return useCallback(() => {
    turnedAt.current = performance.now();
    isSameSeries.current = true;
  }, []);
}
