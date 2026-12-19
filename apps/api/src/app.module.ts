import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseModule } from './database/database.module.js';
import { models } from './database/models.js';
import { ENV, type Env } from './env.js';
import { HealthController } from './health/health.controller.js';
import { SameOriginGuard } from './http/same-origin.guard.js';
import { PoliciesController } from './policies/policies.controller.js';
import { PoliciesService } from './policies/policies.service.js';
import { PageText } from './policies/page-text.js';
import { PolicyReading } from './policies/policy-reading.js';
import { SamplesController } from './policies/samples.controller.js';
import { DemoController } from './session/demo.controller.js';
import { Limits } from './session/limits.js';
import { Workspaces } from './session/workspaces.js';

@Module({})
export class AppModule {
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      // Global, so that any module can inject ENV.
      global: true,
      imports: [DatabaseModule.register(env), models],
      controllers: [HealthController, DemoController, SamplesController, PoliciesController],
      providers: [
        { provide: ENV, useValue: env },
        { provide: APP_GUARD, useClass: SameOriginGuard },
        Limits,
        Workspaces,
        PageText,
        PolicyReading,
        PoliciesService,
      ],
      exports: [ENV],
    };
  }
}
