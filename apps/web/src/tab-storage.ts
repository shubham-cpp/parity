/*
 * What one browser tab remembers until it is closed. A browser can block this or run out of space. Then
 * nothing is remembered, and everything else goes on.
 */

export function recall(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Returns whether it is stored. */
export function remember(key: string, value: string): boolean {
  try {
    sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function forget(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Then there is nothing to forget.
  }
}

/** What `remember` stored as JSON. Another version of the page may have stored something else. */
export function recallValid<T>(key: string, isValid: (value: unknown) => value is T): T | null {
  const text = recall(key);
  const value: unknown = text ? JSON.parse(text) : null;
  return isValid(value) ? value : null;
}
