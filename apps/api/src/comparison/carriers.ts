import { NotFoundException } from '@nestjs/common';
import type { Carrier } from '@parity/carriers';

/** Injection token for the carriers to ask. The tests add one to show that nothing else changes. */
export const CARRIERS = Symbol('CARRIERS');

export function carrierIn(carriers: readonly Carrier[], carrierId: string): Carrier {
  const carrier = carriers.find(({ id }) => id === carrierId);
  if (!carrier) throw new NotFoundException('There is no such carrier');
  return carrier;
}
