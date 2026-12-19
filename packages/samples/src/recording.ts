import { z } from 'zod';

export const recordingSchema = z.strictObject({
  model: z.string(),
  recordedAt: z.iso.datetime(),
  milliseconds: z.int().positive(),
  /** The PDF this belongs to. A recording of an older PDF is refused by a test. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Exactly what the model returned. It is parsed and checked again each time it is used. */
  output: z.string(),
});

export type Recording = z.infer<typeof recordingSchema>;
