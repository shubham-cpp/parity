import type { ApiResponseSchemaHost } from '@nestjs/swagger';
import { z } from 'zod';

/** Describes a shared Zod schema in the OpenAPI document. */
export function openApiSchema(schema: z.ZodType): ApiResponseSchemaHost['schema'] {
  return z.toJSONSchema(schema, { target: 'openapi-3.0' }) as ApiResponseSchemaHost['schema'];
}
