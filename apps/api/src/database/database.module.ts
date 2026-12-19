import { Module, type DynamicModule } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import type { ConnectOptions } from 'mongoose';
import { ENV, type Env } from '../env.js';
import { Database } from './database.js';

/** One small pool per process. Vercel reuses the process, and so the pool, between requests. */
export const connectOptions: ConnectOptions = {
  maxPoolSize: 5,
  maxIdleTimeMS: 60_000,
  serverSelectionTimeoutMS: 3_000,
  connectTimeoutMS: 3_000,
};

@Module({})
export class DatabaseModule {
  static register(env: Env): DynamicModule {
    return {
      module: DatabaseModule,
      imports: [
        MongooseModule.forRoot(env.MONGODB_URI, {
          ...connectOptions,
          // Start serving even when the database is down, so health can report it.
          lazyConnection: true,
        }),
      ],
      providers: [{ provide: ENV, useValue: env }, Database],
      exports: [Database],
    };
  }
}
