import { Controller, Post, Req, Res } from '@nestjs/common';
import { ApiCreatedResponse, ApiOperation } from '@nestjs/swagger';
import { demoSchema, type Demo } from '@parity/contracts';
import type { Request, Response } from 'express';
import { Database } from '../database/database.js';
import { openApiSchema } from '../http/open-api-schema.js';
import { Workspaces } from './workspaces.js';

@Controller('demo')
export class DemoController {
  constructor(
    private readonly database: Database,
    private readonly workspaces: Workspaces,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Start a demo, or continue the one that is running' })
  @ApiCreatedResponse({ schema: openApiSchema(demoSchema) })
  async start(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Demo> {
    await this.database.ready();
    const workspace =
      (await this.workspaces.find(request)) ?? (await this.workspaces.create(response));
    return { expiresAt: workspace.expiresAt.toISOString() };
  }
}
