import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { currentDemoSchema, demoSchema, freshDemoSchema } from '@parity/contracts';
import type { CurrentDemo, Demo, FreshDemo } from '@parity/contracts';
import type { Request, Response } from 'express';

import { Cases } from '../cases/cases.js';
import { Database } from '../database/database.js';
import type { Workspace } from '../database/models.js';
import { ApiException } from '../http/api.exception.js';
import { openApiSchema } from '../http/open-api-schema.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { Workspaces } from './workspaces.js';

@Controller('demo')
export class DemoController {
  constructor(
    private readonly database: Database,
    private readonly workspaces: Workspaces,
    private readonly cases: Cases,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Return the demo that is running, or null' })
  @ApiOkResponse({ schema: openApiSchema(currentDemoSchema) })
  async get(@Req() request: Request): Promise<CurrentDemo> {
    await this.database.ready();
    const workspace = await this.workspaces.find(request);
    if (!workspace) return { demo: null };
    return { demo: { ...viewOf(workspace), isEmpty: await this.cases.isEmpty(workspace) } };
  }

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
    return viewOf(workspace);
  }

  @Post('fresh')
  @ApiOperation({
    summary: 'Leave the running demo and start an empty one',
    description:
      'The old one stays until its 24 hours are over, and so does the link of its client, but this browser cannot reach it any more. While an offer is out, it asks for `leaveOffer`. A demo that is still empty is kept, so asking again costs nothing.',
  })
  @ApiBody({ schema: openApiSchema(freshDemoSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(demoSchema) })
  async startFresh(
    @Req() request: Request,
    @Body(new ZodPipe(freshDemoSchema)) { leaveOffer }: FreshDemo,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Demo> {
    await this.database.ready();
    const old = await this.workspaces.find(request);
    if (old && (await this.cases.isEmpty(old))) return viewOf(old);
    if (old && !leaveOffer && (await this.cases.hasOfferOut(old))) {
      throw new ApiException(
        409,
        'OFFER_WOULD_BE_LEFT',
        'An offer is out with a client. After a fresh start you can no longer bind it or take it back.',
      );
    }
    return viewOf(await this.workspaces.create(response));
  }
}

const viewOf = ({ expiresAt }: Workspace): Demo => ({ expiresAt: expiresAt.toISOString() });
