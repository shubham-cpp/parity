import { z } from 'zod';

const shared = {
  /** The PDF this belongs to. A recording of an older PDF is refused by a test. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Exactly what the model returned. It is parsed and checked again each time it is used. */
  output: z.string(),
};

export const recordingSchema = z.discriminatedUnion('author', [
  z.strictObject({
    author: z.literal('placeholder'),
    note: z.literal(
      'Placeholder written by hand, with mistakes on purpose. No model has read this document.',
    ),
    ...shared,
  }),
  z.strictObject({
    author: z.literal('model'),
    model: z.string(),
    recordedAt: z.iso.datetime(),
    milliseconds: z.int().positive(),
    ...shared,
  }),
]);

export type Recording = z.infer<typeof recordingSchema>;
