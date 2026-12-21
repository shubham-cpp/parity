import { Body, Controller, Delete, Get, Param, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiQuery } from '@nestjs/swagger';
import {
  acceptRequestSchema,
  itemIdSchema,
  policySchema,
  quotesViewSchema,
  reviewViewSchema,
} from '@parity/contracts';
import type { AcceptRequest, QuotesView, ReviewView } from '@parity/contracts';
import type { ItemId } from '@parity/coverage';

import type { Workspace } from '../database/models.js';
import { openApiSchema } from '../http/open-api-schema.js';
import { revisionPipe, revisionQuery } from '../http/revision.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { CurrentWorkspace, SessionGuard } from '../session/session.guard.js';
import { ReviewsService } from './reviews.service.js';

const itemIdPipe = new ZodPipe(itemIdSchema);

@Controller('policies/:policyId')
@UseGuards(SessionGuard)
@ApiOkResponse({ schema: openApiSchema(reviewViewSchema) })
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get('quotes')
  @ApiOperation({
    summary: 'Ask every carrier for a quote, and compare each with the current policy',
    description: 'A carrier that declines, lacks an answer or fails does not affect the others.',
  })
  @ApiOkResponse({ schema: openApiSchema(quotesViewSchema) })
  quotes(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
  ): Promise<QuotesView> {
    return this.reviews.quotes(workspace, policyId);
  }

  @Get('reviews/:carrierId')
  @ApiOperation({ summary: 'Return one quote with every item and what is still open' })
  get(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
  ): Promise<ReviewView> {
    return this.reviews.get(workspace, policyId, carrierId);
  }

  @Put('reviews/:carrierId/endorsements/:endorsementId')
  @ApiQuery(revisionQuery)
  @ApiOperation({
    summary: 'Add an endorsement, then quote and compare again',
    description: 'It takes the place of any endorsement that sets the same item.',
  })
  addEndorsement(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('endorsementId') endorsementId: string,
    @Query('revision', revisionPipe) revision: number,
  ): Promise<ReviewView> {
    return this.reviews.addEndorsement({ workspace, policyId, carrierId, revision }, endorsementId);
  }

  @Delete('reviews/:carrierId/endorsements/:endorsementId')
  @ApiQuery(revisionQuery)
  @ApiOperation({ summary: 'Remove an endorsement' })
  removeEndorsement(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('endorsementId') endorsementId: string,
    @Query('revision', revisionPipe) revision: number,
  ): Promise<ReviewView> {
    return this.reviews.removeEndorsement(
      { workspace, policyId, carrierId, revision },
      endorsementId,
    );
  }

  @Put('reviews/:carrierId/acceptances/:itemId')
  @ApiQuery(revisionQuery)
  @ApiOperation({
    summary: 'Ask the client to accept an item, with a reason',
    description:
      'For one that is lost or reduced, or that the current policy does not state. It holds only while nothing about the item changes.',
  })
  @ApiBody({ schema: openApiSchema(acceptRequestSchema) })
  accept(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('itemId', itemIdPipe) itemId: ItemId,
    @Query('revision', revisionPipe) revision: number,
    @Body(new ZodPipe(acceptRequestSchema)) { reason }: AcceptRequest,
  ): Promise<ReviewView> {
    return this.reviews.accept({ workspace, policyId, carrierId, revision }, itemId, reason);
  }

  @Delete('reviews/:carrierId/acceptances/:itemId')
  @ApiQuery(revisionQuery)
  @ApiOperation({ summary: 'Withdraw an acceptance, so that the item is open again' })
  withdraw(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('itemId', itemIdPipe) itemId: ItemId,
    @Query('revision', revisionPipe) revision: number,
  ): Promise<ReviewView> {
    return this.reviews.withdraw({ workspace, policyId, carrierId, revision }, itemId);
  }

  @Put('reviews/:carrierId/supplied/:itemId')
  @ApiQuery(revisionQuery)
  @ApiOperation({ summary: 'Supply a value that the carrier left out of its quote' })
  @ApiBody({ schema: openApiSchema(policySchema.shape.contents) })
  supply(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('itemId', itemIdPipe) itemId: ItemId,
    @Query('revision', revisionPipe) revision: number,
    @Body() body: unknown,
  ): Promise<ReviewView> {
    // Which values fit depends on the item, so a decorator cannot check this.
    const value = new ZodPipe(policySchema.shape[itemId]).transform(body);
    return this.reviews.supply({ workspace, policyId, carrierId, revision }, itemId, value);
  }

  @Delete('reviews/:carrierId/supplied/:itemId')
  @ApiQuery(revisionQuery)
  @ApiOperation({ summary: 'Remove a supplied value, so that the item is unclear again' })
  removeSupplied(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('itemId', itemIdPipe) itemId: ItemId,
    @Query('revision', revisionPipe) revision: number,
  ): Promise<ReviewView> {
    return this.reviews.removeSupplied({ workspace, policyId, carrierId, revision }, itemId);
  }
}
