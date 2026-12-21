import type { ApiQueryOptions } from '@nestjs/swagger';
import { revisionQuerySchema } from '@parity/contracts';

import { ZodPipe } from './zod.pipe.js';

/** For every request that changes a case: `@Query('revision', revisionPipe) revision: number`. */
export const revisionPipe = new ZodPipe(revisionQuerySchema);

export const revisionQuery: ApiQueryOptions = {
  name: 'revision',
  schema: { type: 'integer', minimum: 0 },
  description:
    'The revision that the page showed. If something was changed since, the answer is 409 with the code `CASE_CHANGED`, and nothing is saved.',
};
