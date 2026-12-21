import {
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  StreamableFile,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { samplesSchema } from '@parity/contracts';
import type { Samples } from '@parity/contracts';
import { samples } from '@parity/samples';

import { ENV } from '../env.js';
import type { Env } from '../env.js';
import { openApiSchema } from '../http/open-api-schema.js';

@Controller('samples')
export class SamplesController {
  constructor(@Inject(ENV) private readonly env: Env) {}

  @Get()
  @ApiOperation({ summary: 'List the sample policies' })
  @ApiOkResponse({ schema: openApiSchema(samplesSchema) })
  list(): Samples {
    return {
      samples: samples.map(({ id, insured, insurer, about }) => ({ id, insured, insurer, about })),
      acceptsAnyPdf: this.env.ALLOW_ANY_PDF,
    };
  }

  @Get(':id/pdf')
  @Header('Content-Type', 'application/pdf')
  @ApiOperation({ summary: 'Download a sample policy' })
  pdf(@Param('id') id: string): StreamableFile {
    const sample = samples.find((candidate) => candidate.id === id);
    if (!sample) throw new NotFoundException('There is no such sample');
    return new StreamableFile(sample.pdf, { disposition: `inline; filename="${sample.id}.pdf"` });
  }
}
