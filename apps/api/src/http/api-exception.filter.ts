import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { ApiError } from '@parity/contracts';
import type { Response } from 'express';

import { ApiException } from './api.exception.js';
import { REQUEST_ID_HEADER } from './response-headers.js';
import { InvalidRequestException } from './zod.pipe.js';

/**
 * Turns every failure into the shared `ApiError` body. Details of unexpected 5xx errors stay in the
 * log.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = String(response.getHeader(REQUEST_ID_HEADER));
    // Nest has already turned Express's own errors (malformed JSON or address, body too large) into
    // HttpExceptions. Any other error is ours or an upstream service's, whatever `status` it carries.
    // Express middleware must not pass upstream errors to next(): Nest would trust their `status`.
    const status: number =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const isServerError = status >= 500;

    if (isServerError) {
      this.logger.error(
        `Request ${requestId} failed`,
        exception instanceof Error ? exception.stack : exception,
      );
    }
    if (response.headersSent) {
      response.destroy();
      return;
    }

    const body: ApiError = {
      error: {
        code: exception instanceof ApiException ? exception.code : (HttpStatus[status] ?? 'ERROR'),
        message: messageFor(status, exception),
        requestId,
        ...(exception instanceof InvalidRequestException && { issues: exception.issues }),
      },
    };
    response.status(status).json(body);
  }
}

function messageFor(status: number, exception: unknown): string {
  if (exception instanceof ApiException) return exception.message;
  if (status < 500 && exception instanceof HttpException) return exception.message;
  return status === 503
    ? 'The service is not available right now. Please try again shortly.'
    : 'Something went wrong on our side';
}
