import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { carriers as registered } from '@parity/carriers';
import type { Carrier } from '@parity/carriers';

import { Cases } from './cases/cases.js';
import { CARRIERS } from './comparison/carriers.js';
import { ReviewsController } from './comparison/reviews.controller.js';
import { ReviewsService } from './comparison/reviews.service.js';
import { SubmissionsController } from './comparison/submissions.controller.js';
import { SubmissionsService } from './comparison/submissions.service.js';
import { DatabaseModule } from './database/database.module.js';
import { models } from './database/models.js';
import { ENV } from './env.js';
import type { Env } from './env.js';
import { HealthController } from './health/health.controller.js';
import { SameOriginGuard } from './http/same-origin.guard.js';
import { ClientOffersController } from './offers/client-offers.controller.js';
import { ClientOffersService } from './offers/client-offers.service.js';
import { OffersController } from './offers/offers.controller.js';
import { OffersService } from './offers/offers.service.js';
import { PageText } from './policies/page-text.js';
import { PoliciesController } from './policies/policies.controller.js';
import { PoliciesService } from './policies/policies.service.js';
import { PolicyReading } from './policies/policy-reading.js';
import { SamplesController } from './policies/samples.controller.js';
import { DemoController } from './session/demo.controller.js';
import { Limits } from './session/limits.js';
import { Workspaces } from './session/workspaces.js';

@Module({})
export class AppModule {
  static register(env: Env, carriers: readonly Carrier[] = registered): DynamicModule {
    return {
      module: AppModule,
      // Global, so that any module can inject ENV.
      global: true,
      imports: [DatabaseModule.register(env), models],
      controllers: [
        HealthController,
        DemoController,
        SamplesController,
        PoliciesController,
        SubmissionsController,
        ReviewsController,
        OffersController,
        ClientOffersController,
      ],
      providers: [
        { provide: ENV, useValue: env },
        { provide: CARRIERS, useValue: carriers },
        { provide: APP_GUARD, useClass: SameOriginGuard },
        Limits,
        Workspaces,
        PageText,
        PolicyReading,
        Cases,
        PoliciesService,
        SubmissionsService,
        ReviewsService,
        OffersService,
        ClientOffersService,
      ],
      exports: [ENV],
    };
  }
}
