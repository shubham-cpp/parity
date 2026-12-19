import { z } from 'zod';

/**
 * The body of a failed request under `/api/v1`. Only the health check differs: its 503 carries a
 * `Health` body. `requestId` matches the `X-Request-Id` header.
 */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
    /** Present when the request did not match its schema. `path` is dotted, e.g. `address.zip`. */
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

export type ApiError = z.infer<typeof apiErrorSchema>;
