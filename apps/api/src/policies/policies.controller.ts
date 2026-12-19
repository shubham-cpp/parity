import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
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
} from '@nestjs/swagger';
import {
  confirmRequestSchema,
  pdfLimits,
  pickSampleSchema,
  policyViewSchema,
  type ConfirmRequest,
  type PolicyView,
} from '@parity/contracts';
import type { Workspace } from '../database/models.js';
import { openApiSchema } from '../http/open-api-schema.js';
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
    summary: 'Read a policy: a sample, or an uploaded PDF in the field `file`',
    description: 'A PDF that this demo has read already is returned as it is.',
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

  @Get(':id')
  @ApiOperation({ summary: 'Return a policy with its page text, values and sources' })
  @ApiOkResponse({ schema: openApiSchema(policyViewSchema) })
  get(@CurrentWorkspace() workspace: Workspace, @Param('id') id: string): Promise<PolicyView> {
    return this.policies.get(workspace, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Confirm one item, or every value that passed the source check',
    description: 'Items that need a look or failed the check can only be confirmed one at a time.',
  })
  @ApiBody({ schema: openApiSchema(confirmRequestSchema) })
  @ApiOkResponse({ schema: openApiSchema(policyViewSchema) })
  confirm(
    @CurrentWorkspace() workspace: Workspace,
    @Param('id') id: string,
    @Body(new ZodPipe(confirmRequestSchema)) request: ConfirmRequest,
  ): Promise<PolicyView> {
    return this.policies.confirm(workspace, id, request);
  }
}
