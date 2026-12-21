import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
} from '@nestjs/swagger';
import { offerViewSchema, sendRequestSchema, sentViewSchema } from '@parity/contracts';
import type { OfferView, SendRequest, SentView } from '@parity/contracts';

import type { Workspace } from '../database/models.js';
import { openApiSchema } from '../http/open-api-schema.js';
import { revisionPipe, revisionQuery } from '../http/revision.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { CurrentWorkspace, SessionGuard } from '../session/session.guard.js';
import { OffersService } from './offers.service.js';

/** The agent's side. Nothing here can sign. */
@Controller('policies/:policyId/offer')
@UseGuards(SessionGuard)
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Get()
  @ApiOperation({ summary: 'Return what was sent to the client, and how far it is' })
  @ApiOkResponse({ schema: openApiSchema(offerViewSchema) })
  get(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
  ): Promise<OfferView> {
    return this.offers.get(workspace, policyId);
  }

  @Post()
  @ApiQuery(revisionQuery)
  @ApiOperation({
    summary: 'Send one quote to the client, and lock the case',
    description:
      'Only a quote with nothing left to resolve. What the client sees is stored as it is now. An offer that the client sent back is refused until something in it changes or a new `message` says something about it. The `token` for the link is in this reply and never again.',
  })
  @ApiBody({ schema: openApiSchema(sendRequestSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(sentViewSchema) })
  send(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Query('revision', revisionPipe) revision: number,
    @Body(new ZodPipe(sendRequestSchema)) request: SendRequest,
  ): Promise<SentView> {
    return this.offers.send({ workspace, policyId, revision }, request);
  }

  @Delete()
  @ApiQuery(revisionQuery)
  @ApiOperation({
    summary: 'Take the offer back, with its link and any signature, and unlock the case',
    description: 'Not possible once the policy is bound.',
  })
  @ApiOkResponse({ schema: openApiSchema(offerViewSchema) })
  takeBack(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Query('revision', revisionPipe) revision: number,
  ): Promise<OfferView> {
    return this.offers.takeBack({ workspace, policyId, revision });
  }

  @Post('binding')
  @HttpCode(200)
  @ApiQuery(revisionQuery)
  @ApiOperation({
    summary: 'Bind what the client signed',
    description:
      'Quotes and compares again, and binds only if that gives exactly what was signed. Sending it again returns the same policy number.',
  })
  @ApiOkResponse({ schema: openApiSchema(offerViewSchema) })
  bind(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Query('revision', revisionPipe) revision: number,
  ): Promise<OfferView> {
    return this.offers.bind({ workspace, policyId, revision });
  }
}
