import type { ReactNode } from 'react';

import { Icon } from './Icon';

/**
 * `bad` is gone or wrong. `less` and `more` are worse than before, because an amount went down or
 * up. `unsure` needs a look, and `plain` is only a fact.
 */
const icons = {
  good: 'ok',
  bad: 'no',
  less: 'less',
  more: 'more',
  unsure: 'ask',
  plain: null,
} as const;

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
