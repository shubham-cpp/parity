import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import type { Env } from '../env.js';
import { connectOptions, Database, onFirstConnection } from './database.js';

/** Global, so any feature can inject `Database` and register its own models. */
@Module({})
export class DatabaseModule {
  static register(env: Env): DynamicModule {
    return {
      module: DatabaseModule,
      global: true,
      imports: [
        MongooseModule.forRoot(env.MONGODB_URI, {
          ...connectOptions,
          // Start serving even when the database is down, so health can report it.
          lazyConnection: true,
          onConnectionCreate: onFirstConnection,
        }),
      ],
      providers: [Database],
      exports: [Database],
    };
  }
}
