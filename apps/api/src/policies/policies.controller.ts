import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
} from '@nestjs/swagger';
import {
  confirmRequestSchema,
  pdfLimits,
  pickSampleSchema,
  policyViewSchema,
} from '@parity/contracts';
import type { ConfirmRequest, PolicyView } from '@parity/contracts';

import type { Workspace } from '../database/models.js';
import { openApiSchema } from '../http/open-api-schema.js';
import { revisionPipe, revisionQuery } from '../http/revision.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { CurrentWorkspace, SessionGuard } from '../session/session.guard.js';
import { PoliciesService } from './policies.service.js';

const pickSample = new ZodPipe(pickSampleSchema);

@Controller('policies')
@UseGuards(SessionGuard)
export class PoliciesController {
  constructor(private readonly policies: PoliciesService) {}

  @Post()
  // In memory only: the PDF is read and then forgotten.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: pdfLimits.bytes, files: 1 } }))
  @ApiOperation({
    summary: 'Open a policy: a sample, or an uploaded PDF in the field `file`',
    description:
      'Returns the page text at once. A policy that is `unread` gets its values from `POST /policies/:id/reading`. A PDF that this demo has already is returned as it is.',
  })
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({ schema: openApiSchema(pickSampleSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(policyViewSchema) })
  add(
    @CurrentWorkspace() workspace: Workspace,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Body() body: unknown,
  ): Promise<PolicyView> {
    return file
      ? this.policies.add(workspace, file.buffer)
      : this.policies.addSample(workspace, pickSample.transform(body).sampleId);
  }

  @Post('prepared')
  @ApiOperation({
    summary: 'Open the sample bakery with its values confirmed and its questions answered',
    description:
      'For a visitor who skips both steps. Takes no other policy. What the agent confirmed or answered stays, and the rest is marked as `prepared`.',
  })
  @ApiCreatedResponse({ schema: openApiSchema(policyViewSchema) })
  addPrepared(@CurrentWorkspace() workspace: Workspace): Promise<PolicyView> {
    return this.policies.addPrepared(workspace);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Return a policy with its page text, values and sources' })
  @ApiOkResponse({ schema: openApiSchema(policyViewSchema) })
  get(@CurrentWorkspace() workspace: Workspace, @Param('id') id: string): Promise<PolicyView> {
    return this.policies.get(workspace, id);
  }

  @Post(':id/reading')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Read the values with the AI, and answer when that is done',
    description:
      'Also tries a `failed` reading again. While another request reads the policy, the answer comes at once with the state `reading`: ask for the policy again until that changes.',
  })
  @ApiOkResponse({ schema: openApiSchema(policyViewSchema) })
  read(@CurrentWorkspace() workspace: Workspace, @Param('id') id: string): Promise<PolicyView> {
    return this.policies.read(workspace, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Confirm one item, as it was read or with another value',
    description:
      'Always one item at a time. `read` is the read value that the agent saw. If it is not the stored one, the answer is 409 and nothing is confirmed.',
  })
  @ApiQuery(revisionQuery)
  @ApiBody({ schema: openApiSchema(confirmRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(policyViewSchema) })
  confirm(
    @CurrentWorkspace() workspace: Workspace,
    @Param('id') id: string,
    @Query('revision', revisionPipe) revision: number,
    @Body(new ZodPipe(confirmRequestSchema)) request: ConfirmRequest,
  ): Promise<PolicyView> {
    return this.policies.confirm(workspace, id, revision, request);
  }
}
