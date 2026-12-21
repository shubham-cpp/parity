import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { CookieOptions, Request, Response } from 'express';
import type { Model } from 'mongoose';

import type { Workspace } from '../database/models.js';
import { ENV } from '../env.js';
import type { Env } from '../env.js';
import { ApiException } from '../http/api.exception.js';
import { Limits, thisHour } from './limits.js';

const LIFETIME_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class Workspaces {
  private readonly cookieName: string;
  private readonly cookieOptions: CookieOptions;

  constructor(
    @InjectModel('Workspace') private readonly workspaces: Model<Workspace>,
    @Inject(ENV) private readonly env: Env,
    private readonly limits: Limits,
  ) {
    const secure = !env.INSECURE_COOKIE;
    // Browsers accept a `__Host-` cookie only over HTTPS and from this exact host, so a neighbouring
    // subdomain cannot plant a session.
    this.cookieName = secure ? '__Host-session' : 'session';
    this.cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/' };
  }

  /** The workspace of this request's cookie. MongoDB deletes late, so the time is checked too. */
  async find(request: Request): Promise<Workspace | null> {
    const token = this.tokenIn(request.headers.cookie);
    if (!token) return null;
    return this.workspaces
      .findOne({ tokenHash: hash(token), expiresAt: { $gt: new Date() } })
      .lean<Workspace>();
  }

  async create(response: Response): Promise<Workspace> {
    if (!(await this.limits.take(`workspaces:${thisHour()}`, this.env.WORKSPACES_PER_HOUR))) {
      throw new ApiException(
        429,
        'DEMO_BUSY',
        'Too many demos were started this hour. Please try again in an hour.',
      );
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + LIFETIME_MS);
    const workspace = await this.workspaces.create({ tokenHash: hash(token), expiresAt });
    response.cookie(this.cookieName, token, { ...this.cookieOptions, maxAge: LIFETIME_MS });
    return workspace;
  }

  private tokenIn(cookies = ''): string | undefined {
    const prefix = `${this.cookieName}=`;
    return cookies
      .split('; ')
      .find((cookie) => cookie.startsWith(prefix))
      ?.slice(prefix.length);
  }
}

/** For tokens of 256 random bits, where a plain fast hash is enough. Slow hashes are for passwords. */
export const hash = (token: string) => createHash('sha256').update(token).digest('hex');
