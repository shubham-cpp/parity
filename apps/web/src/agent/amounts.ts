const plain = (text: string) => text.replaceAll(/[\s$,]/g, '');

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

/** Amounts with thousands separators. Text that is something else, such as "35k", stays as typed. */
export function groupDigits(text: string): string {
  if (!/^[\d\s$,]*(\.\d*)?$/.test(text)) return text;
  const [whole = '', ...cents] = plain(text).split('.');
  return [whole.replaceAll(/\B(?=(\d{3})+$)/g, ','), ...cents].join('.');
}

const typed = (text: string) => text.replaceAll(/[^\d.]/g, '').length;

/**
 * Where the cursor belongs in the grouped text: after as many digits as before. Deleting forwards
 * also steps over the comma, because the next press would meet the same one again.
 */
export function cursorIn(grouped: string, textBefore: string, isForwards = false): number {
  const wanted = typed(textBefore);
  let at = 0;
  while (typed(grouped.slice(0, at)) < wanted) at += 1;
  return isForwards && grouped[at] === ',' ? at + 1 : at;
}
