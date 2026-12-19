import type { Carrier } from './carrier.js';
import { brindlemoor } from './definitions/brindlemoor.js';
import { ferrowick } from './definitions/ferrowick.js';
import { northgale } from './definitions/northgale.js';

/** Every carrier Parity asks for a quote. All are fictional. Add a new one here. */
export const carriers: readonly Carrier[] = [northgale, brindlemoor, ferrowick];
