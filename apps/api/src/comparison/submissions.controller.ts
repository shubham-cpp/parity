import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { saveSubmissionSchema, submissionViewSchema } from '@parity/contracts';
import type { SaveSubmission, SubmissionView } from '@parity/contracts';

import type { Workspace } from '../database/models.js';
import { openApiSchema } from '../http/open-api-schema.js';
import { revisionPipe, revisionQuery } from '../http/revision.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { CurrentWorkspace, SessionGuard } from '../session/session.guard.js';
import { SubmissionsService } from './submissions.service.js';

@Controller('policies/:policyId/submission')
@UseGuards(SessionGuard)
export class SubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Get()
  @ApiOperation({
    summary: 'Return the one form for all carriers, with the saved answers',
    description: 'The answer is 409 until every value of the policy is confirmed.',
  })
  @ApiOkResponse({ schema: openApiSchema(submissionViewSchema) })
  get(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
  ): Promise<SubmissionView> {
    return this.submissions.get(workspace, policyId);
  }

  @Patch()
  @ApiOperation({
    summary: 'Save the answers that changed, and return the questions to ask now',
    description: 'Only what is sent changes. Null removes an answer.',
  })
  @ApiQuery(revisionQuery)
  @ApiBody({ schema: openApiSchema(saveSubmissionSchema) })
  @ApiOkResponse({ schema: openApiSchema(submissionViewSchema) })
  save(
    @CurrentWorkspace() workspace: Workspace,
    @Param('policyId') policyId: string,
    @Query('revision', revisionPipe) revision: number,
    @Body(new ZodPipe(saveSubmissionSchema)) changes: SaveSubmission,
  ): Promise<SubmissionView> {
    return this.submissions.save(workspace, policyId, revision, changes);
  }
}
