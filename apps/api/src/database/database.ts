import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ConnectionStates, type Connection } from 'mongoose';
import { ENV, type Env } from '../env.js';
import { connectOptions } from './database.module.js';

const CHECK_TIMEOUT_MS = 5_000;

@Injectable()
export class Database {
  private readonly logger = new Logger(Database.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Asks MongoDB for a reply. Always settles within `CHECK_TIMEOUT_MS`. */
  async isUp(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`No reply within ${CHECK_TIMEOUT_MS} ms`));
      }, CHECK_TIMEOUT_MS);
    });
    try {
      await Promise.race([this.ping(), timeout]);
      return true;
    } catch (error) {
      this.logger.warn(
        `Database check failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return false;
    } finally {
      clearTimeout(timer);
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
    }
    await connection.asPromise();
    await connection.db?.command({ ping: 1 });
  }
}
