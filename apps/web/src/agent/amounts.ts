const plain = (text: string) => text.replace(/[\s$,]/g, '');

/** Dollars, with or without cents, to integer cents. Undefined when the text is something else. */
export function parseDollars(text: string, maxDigits: number): number | undefined {
  const match = /^(\d+)(?:\.\d{1,2})?$/.exec(plain(text));
  if (!match?.[1] || match[1].length > maxDigits) return undefined;
  return Math.round(Number(match[0]) * 100);
}

export function parseWhole(text: string, maxDigits: number): number | undefined {
  const digits = plain(text);
  return /^\d+$/.test(digits) && digits.length <= maxDigits ? Number(digits) : undefined;
}
