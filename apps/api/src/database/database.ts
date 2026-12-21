import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { attachDatabasePool } from '@vercel/functions';
import { ConnectionStates } from 'mongoose';
import type { Connection, ConnectOptions, mongo } from 'mongoose';

import { ENV } from '../env.js';
import type { Env } from '../env.js';

/** One small pool per process. Vercel reuses the process, and so the pool, between requests. */
export const connectOptions = {
  maxPoolSize: 5,
  // `Database.ready` makes the indexes, so that a failed first connection does not skip them.
  autoCreate: false,
  autoIndex: false,
  // Vercel keeps a function running this long after a request, to close its idle connections.
  maxIdleTimeMS: 5_000,
  serverSelectionTimeoutMS: 3_000,
  connectTimeoutMS: 3_000,
} satisfies ConnectOptions;

/** For a reply from MongoDB, so that a visitor soon hears when it is down. */
const REPLY_TIMEOUT_MS = 5_000;
/**
 * Only for the first request of a process, once MongoDB has replied. A free cluster that was idle
 * can be slow at this. Together they stay under the 15 seconds that the web app waits.
 */
const INDEXES_TIMEOUT_MS = 8_000;

const logger = new Logger('Database');

/** Nobody awaits the first attempt, and an unhandled rejection would end the process. */
export function onFirstConnection(connection: Connection): void {
  closeIdleBeforeSuspend(connection);
  connection.asPromise().catch((error: unknown) => {
    logger.warn(`Database connection failed: ${messageOf(error)}`);
  });
}

@Injectable()
export class Database {
  private indexes: Promise<unknown> | undefined;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * Await this before using a model. It resolves once MongoDB replies, after reconnecting if
   * needed, and once the indexes exist. Otherwise it fails the request with a 503.
   */
  async ready(): Promise<void> {
    try {
      await within(REPLY_TIMEOUT_MS, 'No reply', this.ping());
      await within(INDEXES_TIMEOUT_MS, 'No indexes', this.makeIndexes());
    } catch (error) {
      logger.warn(`Database is not ready: ${messageOf(error)}`);
      throw new ServiceUnavailableException();
    }
  }

  private async ping(): Promise<void> {
    const { connection } = this;
    // The driver reconnects by itself after an outage, but only once it has connected at least
    // once. Mongoose never retries a failed first connection, so do that here.
    if (!connection.db && connection.readyState === ConnectionStates.disconnected) {
      connection.openUri(this.env.MONGODB_URI, connectOptions).catch(() => {
        // Reported by asPromise() below.
      });
      closeIdleBeforeSuspend(connection);
    }
    await connection.asPromise();
    await connection.db?.command({ ping: 1 });
  }

  /** Nothing may be stored before the indexes that delete it after 24 hours exist. */
  private async makeIndexes(): Promise<void> {
    this.indexes ??= Promise.all(
      Object.values(this.connection.models).map((model) => model.createIndexes()),
    ).catch((error: unknown) => {
      this.indexes = undefined; // try again on the next request
      throw error;
    });
    await this.indexes;
  }
}

async function within(ms: number, problem: string, work: Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${problem} within ${ms} ms`));
    }, ms);
  });
  try {
    await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Call after every open, because each one makes a new client. Does nothing outside Vercel. */
function closeIdleBeforeSuspend(connection: Connection): void {
  // SAFETY: There is no client when the connection string is malformed, whatever the types say.
  const client = connection.getClient() as mongo.MongoClient | undefined;
  if (client) attachDatabasePool(client);
}

/** Only the message: the full error can hold connection details. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}
