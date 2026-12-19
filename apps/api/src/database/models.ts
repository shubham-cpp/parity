/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
   Mongoose types a field's options as a class, but is meant to be given plain objects. */
import { MongooseModule } from '@nestjs/mongoose';
import type { Confirmed, Extracted, Origin } from '@parity/contracts';
import type { Answers } from '@parity/carriers';
import type { ItemId, Review, Value } from '@parity/coverage';
import { Schema, type Types } from 'mongoose';

// Our own Zod schemas check this data on the way in, so Mongoose only stores it. `Mixed` also keeps
// policy text out of Mongoose's error messages.
const { Mixed, ObjectId } = Schema.Types;
const required = true;
/** MongoDB deletes the document once this time has passed. */
const expiresAt = { type: Date, required, expires: 0 };

export interface Workspace {
  _id: Types.ObjectId;
  /** SHA-256 of the session token. A copy of the database is no way into a session. */
  tokenHash: string;
  expiresAt: Date;
}

/** One client: their policy, the answers about them and the decisions about each quote. */
export interface StoredPolicy {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  title: string;
  /** Identifies the PDF. The PDF itself is never stored. */
  sha256: string;
  pages: string[];
  /**
   * Set while a request reads the policy, so that no other one does. When it passes without values,
   * the reading failed or was cut off, and another may start. Missing before the first reading.
   */
  readingUntil?: Date;
  /** Comes together with `extracted`. */
  origin?: Origin;
  /** What was read. Missing until then, and never changed afterwards. */
  extracted?: Extracted;
  /** What the agent confirmed, how and when. Only this counts as the policy. */
  confirmed: { [I in ItemId]?: Confirmed<I> };
  /** The agent's answers about the client, by question. */
  answers: Record<string, boolean | number | string>;
  currentPremiumCents: number | null;
  /** By carrier id. A carrier that nothing was decided about is missing. */
  reviews: Record<string, Decisions>;
  /** Goes up by one with every change to `confirmed` and what follows it. See `Cases.change`. */
  revision: number;
  expiresAt: Date;
}

/**
 * The agent's decisions about one carrier's quote. Prices are never stored: they are worked out from
 * this, the answers and the policy each time.
 */
export interface Decisions {
  /** Ids of the ones added. */
  endorsements: string[];
  supplied: { [I in ItemId]?: Supplied };
  accepted: Review['accepted'];
}

export interface Supplied {
  value: Value;
  /**
   * The answers that the carrier had when it gave the value. Null when they have changed since: the
   * value no longer counts then, and is only offered to be confirmed.
   */
  answers: Answers | null;
}

export interface Counter {
  _id: string;
  count: number;
  expiresAt: Date;
}

export const models = MongooseModule.forFeature([
  {
    name: 'Workspace',
    schema: new Schema<Workspace>({
      tokenHash: { type: String, required, unique: true },
      expiresAt,
    }),
  },
  {
    name: 'Policy',
    schema: new Schema<StoredPolicy>(
      {
        workspaceId: { type: ObjectId, required },
        title: { type: String, required },
        sha256: { type: String, required },
        pages: { type: [String], required },
        readingUntil: Date,
        origin: Mixed,
        extracted: Mixed,
        confirmed: { type: Mixed, required },
        answers: { type: Mixed, required },
        currentPremiumCents: { type: Number, default: null },
        reviews: { type: Mixed, required },
        revision: { type: Number, required },
        expiresAt,
      },
      { minimize: false }, // keeps `{}`
      // A demo has each PDF once, also when two requests for it arrive together.
    ).index({ workspaceId: 1, sha256: 1 }, { unique: true }),
  },
  {
    name: 'Counter',
    schema: new Schema<Counter>({ _id: String, count: { type: Number, required }, expiresAt }),
  },
]);
