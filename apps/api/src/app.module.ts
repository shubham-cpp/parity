import { Module, type DynamicModule } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.js';
import { ENV, type Env } from './env.js';
import { HealthController } from './health/health.controller.js';

@Module({})
export class AppModule {
  static register(env: Env): DynamicModule {
    return {
      module: AppModule,
      // Global, so that any module can inject ENV.
      global: true,
      imports: [DatabaseModule.register(env)],
      controllers: [HealthController],
      providers: [{ provide: ENV, useValue: env }],
      exports: [ENV],
    };
  }
}
