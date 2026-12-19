import type { Counts } from '@parity/contracts';

/** One block for each item, worst first. The counts beside it say the same in words. */
export function CoverStrip({ counts, total }: { counts: Counts; total: number }) {
  const { lost, reduced, unclear, improved, gained } = counts;
  const kinds = [
    ...Array<string>(lost).fill('lost'),
    ...Array<string>(reduced).fill('reduced'),
    ...Array<string>(unclear).fill('unclear'),
    ...Array<string>(improved + gained).fill('better'),
  ];
  return (
    <div className="strip" aria-hidden>
      {Array.from({ length: total }, (_, index) => (
        <span key={index} className={`strip-${kinds[index] ?? 'same'}`} />
      ))}
    </div>
  );
}
