import { HttpException } from '@nestjs/common';

/** A failure with a message written for the user. It is shown even for a 5xx status. */
export class ApiException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
  ) {
    super(message, status);
  }
}
