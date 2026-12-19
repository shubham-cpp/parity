import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ApiError } from '@parity/contracts';
import type { Response } from 'express';
import { REQUEST_ID_HEADER } from './response-headers.js';
import { InvalidRequestException } from './zod.pipe.js';

/** Turns every failure into the shared `ApiError` body. Details of 5xx errors stay in the log. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = String(response.getHeader(REQUEST_ID_HEADER));
    const status = statusOf(exception);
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
        code: HttpStatus[status] ?? 'ERROR',
        message:
          !isServerError && exception instanceof Error
            ? exception.message
            : 'Something went wrong on our side',
        requestId,
        ...(exception instanceof InvalidRequestException && { issues: exception.issues }),
      },
    };
    response.status(status).json(body);
  }
}

function statusOf(exception: unknown): number {
  if (exception instanceof HttpException) {
    return exception.getStatus();
  }
  // Express body parsing fails with plain errors that carry a 4xx status.
  if (exception instanceof Error && 'status' in exception) {
    const { status } = exception;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return status;
    }
  }
  return HttpStatus.INTERNAL_SERVER_ERROR;
}
