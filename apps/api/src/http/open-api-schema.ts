import type { ApiResponseSchemaHost } from '@nestjs/swagger';
import { z } from 'zod';

/** Describes a shared Zod schema in the OpenAPI document. */
export function openApiSchema(schema: z.ZodType): ApiResponseSchemaHost['schema'] {
  // SAFETY: With the `openapi-3.0` target, Zod writes the schema object that OpenAPI 3.0 expects.
  return z.toJSONSchema(schema, { target: 'openapi-3.0' }) as ApiResponseSchemaHost['schema'];
}
