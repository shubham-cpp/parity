import { Body, Controller, Delete, Get, Param, Put, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import {
  acceptancesSchema,
  itemIdSchema,
  quotesViewSchema,
  reviewViewSchema,
  suppliedValuesSchema,
  type QuotesView,
  type ReviewView,
} from '@parity/contracts';
import type { Acceptance, ItemId, Value } from '@parity/coverage';
import type { Workspace } from '../database/models.js';
import { openApiSchema } from '../http/open-api-schema.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { CurrentWorkspace, SessionGuard } from '../session/session.guard.js';
import { ReviewsService } from './reviews.service.js';

const acceptances = new ZodPipe(acceptancesSchema);
const suppliedValues = new ZodPipe(suppliedValuesSchema);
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
  @ApiOperation({
    summary: 'Add an endorsement, then quote and compare again',
    description: 'It takes the place of any endorsement that sets the same item.',
  })
  addEndorsement(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('endorsementId') endorsementId: string,
  ): Promise<ReviewView> {
    return this.reviews.addEndorsement(workspace, policyId, carrierId, endorsementId);
  }

  @Delete('reviews/:carrierId/endorsements/:endorsementId')
  @ApiOperation({ summary: 'Remove an endorsement' })
  removeEndorsement(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('endorsementId') endorsementId: string,
  ): Promise<ReviewView> {
    return this.reviews.removeEndorsement(workspace, policyId, carrierId, endorsementId);
  }

  @Put('reviews/:carrierId/acceptances/:itemId')
  @ApiOperation({
    summary: 'Ask the client to accept a lost or reduced item, with a reason',
    description:
      '`current` and `quote` are the two values that the agent saw. If they are not the values now, the answer is 409 and nothing is accepted.',
  })
  @ApiBody({ schema: openApiSchema(acceptancesSchema.shape.contents.unwrap()) })
  accept(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('itemId', itemIdPipe) itemId: ItemId,
    @Body() body: unknown,
  ): Promise<ReviewView> {
    // The schema depends on the item, so it is chosen here and not in a decorator.
    const acceptance = acceptances.transform({ [itemId]: body })[itemId] as Acceptance;
    return this.reviews.accept(workspace, policyId, carrierId, itemId, acceptance);
  }

  @Delete('reviews/:carrierId/acceptances/:itemId')
  @ApiOperation({ summary: 'Withdraw an acceptance, so that the item is open again' })
  withdraw(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('itemId', itemIdPipe) itemId: ItemId,
  ): Promise<ReviewView> {
    return this.reviews.withdraw(workspace, policyId, carrierId, itemId);
  }

  @Put('reviews/:carrierId/supplied/:itemId')
  @ApiOperation({ summary: 'Supply a value that the carrier left out of its quote' })
  @ApiBody({ schema: openApiSchema(suppliedValuesSchema.shape.contents.unwrap()) })
  supply(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('itemId', itemIdPipe) itemId: ItemId,
    @Body() body: unknown,
  ): Promise<ReviewView> {
    const value = suppliedValues.transform({ [itemId]: body })[itemId] as Value;
    return this.reviews.supply(workspace, policyId, carrierId, itemId, value);
  }

  @Delete('reviews/:carrierId/supplied/:itemId')
  @ApiOperation({ summary: 'Remove a supplied value, so that the item is unclear again' })
  removeSupplied(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Param('carrierId') carrierId: string,
    @Param('itemId', itemIdPipe) itemId: ItemId,
  ): Promise<ReviewView> {
    return this.reviews.removeSupplied(workspace, policyId, carrierId, itemId);
  }
}
