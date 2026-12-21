import { Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import { ApiException } from './api.exception.js';

/**
 * Stops other sites from making a visitor's browser change something here. The `SameSite=Lax`
 * cookie already stays home on such requests. This also covers `POST /demo`, which needs no cookie,
 * and neighbouring subdomains. Browsers set this header themselves and a page cannot change it.
 * Programs do not send it, but they carry no visitor's cookie either.
 */
@Injectable()
export class SameOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const site = request.headers['sec-fetch-site'];
    if (request.method === 'GET' || site === undefined || site === 'same-origin') return true;
    throw new ApiException(403, 'CROSS_SITE', 'This request came from another site.');
  }
}
