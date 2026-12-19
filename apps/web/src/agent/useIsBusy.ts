import { useEffect, useState } from 'react';

const signs = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;

/** Whether the agent has done anything on this page. Looks only while `watch` is true. */
export function useIsBusy(watch: boolean) {
  const [isBusy, setIsBusy] = useState(false);
  useEffect(() => {
    if (!watch) return;
    const notice = () => {
      setIsBusy(true);
    };
    for (const sign of signs) window.addEventListener(sign, notice, { passive: true });
    return () => {
      for (const sign of signs) window.removeEventListener(sign, notice);
    };
  }, [watch]);
  return [isBusy, setIsBusy] as const;
}
