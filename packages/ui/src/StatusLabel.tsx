import {
  CheckCircleFilled,
  CloseCircleFilled,
  EyeOutlined,
  MinusCircleOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';

const icons = {
  good: CheckCircleFilled,
  bad: CloseCircleFilled,
  look: EyeOutlined,
  unknown: MinusCircleOutlined,
};

export type StatusTone = keyof typeof icons;

/** A state in words. The icon and colour only repeat what the text says. */
export function StatusLabel({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  const Icon = icons[tone];
  return (
    <span className={`parity-status parity-status-${tone}`}>
      <Icon aria-hidden />
      {children}
    </span>
  );
}
