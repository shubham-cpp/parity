/** Lines of one weight in a square of 14, or of 18 for those beside a note. */
const paths = {
  ok: 'm3 7.4 2.7 2.7L11 4.6',
  no: 'm4 4 6 6m0-6-6 6',
  less: 'M7 3v8m0 0L3.8 7.8M7 11l3.2-3.2',
  more: 'M7 11V3m0 0L3.8 6.2M7 3l3.2 3.2',
  ask: 'M5 5.3C5 4 5.9 3.2 7 3.2s2 .8 2 1.9C9 6.5 7 6.7 7 8.2M7 10.8v.1',
  right: 'm5 3 4 4-4 4',
  upload: 'M7 9V2.5m0 0L4.2 5.3M7 2.5l2.8 2.8M2.5 9.5v2h9v-2',
  info: 'M15.75 9a6.75 6.75 0 1 1-13.5 0 6.75 6.75 0 0 1 13.5 0ZM9 8.3v4M9 5.8v.1',
  alert: 'M15.75 9a6.75 6.75 0 1 1-13.5 0 6.75 6.75 0 0 1 13.5 0ZM9 5.6v4M9 12.2v.1',
} as const;

export type IconName = keyof typeof paths;

/** As large as the text beside it, which says the same, so it is hidden from a screen reader. */
export function Icon({ name }: { name: IconName }) {
  const isLarge = name === 'info' || name === 'alert';
  const box = isLarge ? 18 : 14;
  const size = isLarge ? '1.2857em' : '1em';
  return (
    <svg
      className="parity-icon"
      width={size}
      height={size}
      viewBox={`0 0 ${box} ${box}`}
      aria-hidden
    >
      <path d={paths[name]} />
    </svg>
  );
}
