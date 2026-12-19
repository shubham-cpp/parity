import { Module, type DynamicModule } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.js';
import type { Env } from './env.js';
import { HealthController } from './health/health.controller.js';

@Module({})
export class AppModule {
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule.register(env)],
      controllers: [HealthController],
    };
  }
}
