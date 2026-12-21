import { Body, Controller, createParamDecorator, HttpCode, Post } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { clientOfferSchema, refuseRequestSchema, signRequestSchema } from '@parity/contracts';
import type { ClientOffer, RefuseRequest, SignRequest } from '@parity/contracts';
import type { Request } from 'express';

import { Database } from '../database/database.js';
import { openApiSchema } from '../http/open-api-schema.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { ClientOffersService } from './client-offers.service.js';

/** The secret of the link. In a header, because addresses end up in logs and browser histories. */
const LinkToken = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const { authorization = '' } = context.switchToHttp().getRequest<Request>().headers;
  return authorization.replace(/^Bearer /, '');
});

/** The client's side. It never looks at the session cookie, so an agent cannot sign with theirs. */
@Controller('client-offer')
@ApiBearerAuth()
@ApiOkResponse({ schema: openApiSchema(clientOfferSchema) })
export class ClientOffersController {
  constructor(
    private readonly offers: ClientOffersService,
    private readonly database: Database,
  ) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Open the offer that the link belongs to',
    description: 'It can be repeated. The agent sees when it was opened first.',
  })
  async open(@LinkToken() token: string): Promise<ClientOffer> {
    await this.database.ready();
    return this.offers.open(token);
  }

  @Post('signature')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Sign the offer',
    description:
      'With the fingerprint of what was shown and every item that is given up. The same signature again changes nothing. Another one is refused.',
  })
  @ApiBody({ schema: openApiSchema(signRequestSchema) })
  async sign(
    @LinkToken() token: string,
    @Body(new ZodPipe(signRequestSchema)) request: SignRequest,
  ): Promise<ClientOffer> {
    await this.database.ready();
    return this.offers.sign(token, request);
  }

  @Post('refusal')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Send the offer back to the agent',
    description: 'With the items that the client wants to keep, a note, or both.',
  })
  @ApiBody({ schema: openApiSchema(refuseRequestSchema) })
  async refuse(
    @LinkToken() token: string,
    @Body(new ZodPipe(refuseRequestSchema)) request: RefuseRequest,
  ): Promise<ClientOffer> {
    await this.database.ready();
    return this.offers.refuse(token, request);
  }
}
