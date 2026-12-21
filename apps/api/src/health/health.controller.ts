import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse } from '@nestjs/swagger';
import { healthSchema } from '@parity/contracts';
import type { Health } from '@parity/contracts';
import type { Response } from 'express';

import { Database } from '../database/database.js';
import { openApiSchema } from '../http/open-api-schema.js';

@Controller('health')
export class HealthController {
  constructor(private readonly database: Database) {}

  @Get()
  @ApiOperation({ summary: 'Report whether the API can reach its database' })
  @ApiOkResponse({ schema: openApiSchema(healthSchema) })
  @ApiServiceUnavailableResponse({ schema: openApiSchema(healthSchema) })
  async check(@Res({ passthrough: true }) response: Response): Promise<Health> {
    try {
      await this.database.ready();
      return { status: 'ok', database: 'up' };
    } catch {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'unavailable', database: 'down' };
    }
  }
}
