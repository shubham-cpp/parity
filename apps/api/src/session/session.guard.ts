import { createParamDecorator, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import { Database } from '../database/database.js';
import type { Workspace } from '../database/models.js';
import { ApiException } from '../http/api.exception.js';
import { Workspaces } from './workspaces.js';

type SessionRequest = Request & { workspace?: Workspace };

/** Lets a request through only with a running demo, and remembers its workspace. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly database: Database,
    private readonly workspaces: Workspaces,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    await this.database.ready();
    const workspace = await this.workspaces.find(request);
    if (!workspace) {
      throw new ApiException(
        401,
        'SESSION_ENDED',
        'This demo has ended. Its data is deleted after 24 hours. Start a new one to continue.',
      );
    }
    request.workspace = workspace;
    return true;
  }
}

/** The workspace found by `SessionGuard`. Every query must filter by it. */
export const CurrentWorkspace = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { workspace } = context.switchToHttp().getRequest<SessionRequest>();
  if (!workspace) throw new Error('CurrentWorkspace needs SessionGuard');
  return workspace;
});
