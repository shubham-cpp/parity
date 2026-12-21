import { BadRequestException } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import type { ApiError } from '@parity/contracts';
import type { z } from 'zod';

export class InvalidRequestException extends BadRequestException {
  constructor(readonly issues: NonNullable<ApiError['error']['issues']>) {
    super('The request is not valid');
  }
}

/** Validates one argument: `@Body(new ZodPipe(schema)) body: z.infer<typeof schema>`. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new InvalidRequestException(
        result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
      );
    }
    return result.data;
  }
}
