import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';

import { isDuplicateKey } from '../database/duplicate-key.js';
import type { Counter } from '../database/models.js';

const HOUR_MS = 60 * 60 * 1000;

/** Counters in MongoDB, because each serverless instance has its own memory. */
@Injectable()
export class Limits {
  constructor(@InjectModel('Counter') private readonly counters: Model<Counter>) {}

  /**
   * Uses one of `max` and returns false when none are left. Checking and counting are one database
   * operation, so requests that arrive together cannot all take the last one.
   */
  async take(key: string, max: number): Promise<boolean> {
    if (max <= 0) return false;
    const takeOne = () =>
      this.counters.updateOne(
        { _id: key, count: { $lt: max } },
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + 25 * HOUR_MS) } },
        { upsert: true },
      );
    // With no match, MongoDB tries to insert the key again and fails. That means the limit is
    // reached, or another request just made the counter. Only in the second case a retry succeeds.
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await takeOne();
        return true;
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
      }
    }
    return false;
  }

  /** Whether none are left. Only `take` can promise one. */
  async isUsedUp(key: string, max: number): Promise<boolean> {
    return max <= 0 || (await this.counters.exists({ _id: key, count: { $gte: max } })) !== null;
  }

  /** Returns one that was taken for something that then failed. */
  async giveBack(key: string): Promise<void> {
    await this.counters.updateOne({ _id: key }, { $inc: { count: -1 } });
  }
}

/** Parts of a counter's key, so that a new count starts each day or hour (UTC). */
export const today = () => new Date().toISOString().slice(0, 10);
export const thisHour = () => new Date().toISOString().slice(0, 13);
