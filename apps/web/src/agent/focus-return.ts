import { useEffect, useRef } from 'react';

/**
 * Gives the focus back to the button that opened something, when that closes and its buttons go
 * away.
 */
export function useFocusReturn(isOpen: boolean) {
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!isOpen && wasOpen.current) opener.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);
  return opener;
}
