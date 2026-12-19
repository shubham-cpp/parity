import { z } from 'zod';

/** `GET /api/v1/health`: 200 when `ok`, 503 when `unavailable`. Both carry this body. */
export const healthSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), database: z.literal('up') }),
  z.object({ status: z.literal('unavailable'), database: z.literal('down') }),
]);

export type Health = z.infer<typeof healthSchema>;
