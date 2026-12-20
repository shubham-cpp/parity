import { Icon } from '@parity/ui/plain';
import type { ReactNode } from 'react';

interface Props {
  /** Something went wrong. The words say so too. */
  isBad?: boolean;
  className?: string;
  children: ReactNode;
}

/** Something to know, which asks for nothing. */
export function Note({ isBad = false, className = '', children }: Props) {
  return (
    <div className={`note ${isBad ? 'note-bad' : ''} ${className}`}>
      <Icon name={isBad ? 'alert' : 'info'} />
      <div>{children}</div>
    </div>
  );
}
