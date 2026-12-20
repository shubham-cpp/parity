import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** `bad` is gone or wrong, `less` is worse than before, `unsure` needs a look, `plain` is only a fact. */
const icons = { good: 'ok', bad: 'no', less: 'less', unsure: 'ask', plain: null } as const;

export type StatusTone = keyof typeof icons;

/** A state in words. The icon and colour only repeat what the text says. */
export function StatusLabel({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const icon = icons[tone];
  return (
    <span className={`parity-status parity-status-${tone}`}>
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </span>
  );
}
