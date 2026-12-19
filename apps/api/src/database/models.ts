/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
   Mongoose types a field's options as a class, but is meant to be given plain objects. */
import { MongooseModule } from '@nestjs/mongoose';
import type { Confirmed, Extracted, Origin } from '@parity/contracts';
import type { SuppliedValues } from '@parity/carriers';
import type { ItemId, Review } from '@parity/coverage';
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
  expiresAt: Date;
}

/** The agent's answers about the client. One for each policy. */
export interface StoredSubmission {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  policyId: string;
  answers?: Record<string, boolean | number | string>;
  currentPremiumCents?: number;
  expiresAt: Date;
}

/**
 * The agent's decisions about one carrier's quote. Prices and findings are never stored: they are
 * worked out from this, the answers and the policy each time.
 */
export interface StoredReview {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  policyId: string;
  carrierId: string;
  /** Objects and not lists, so that one operation can add one and remove another. */
  endorsements?: Record<string, true>;
  supplied?: SuppliedValues;
  accepted?: Review['accepted'];
  expiresAt: Date;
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
        expiresAt,
      },
      { minimize: false }, // keeps `confirmed: {}`
      // A demo has each PDF once, also when two requests for it arrive together.
    ).index({ workspaceId: 1, sha256: 1 }, { unique: true }),
  },
  {
    name: 'Submission',
    schema: new Schema<StoredSubmission>({
      workspaceId: { type: ObjectId, required },
      policyId: { type: String, required },
      answers: Mixed,
      currentPremiumCents: Number,
      expiresAt,
    }).index({ workspaceId: 1, policyId: 1 }, { unique: true }),
  },
  {
    name: 'Review',
    schema: new Schema<StoredReview>({
      workspaceId: { type: ObjectId, required },
      policyId: { type: String, required },
      carrierId: { type: String, required },
      endorsements: Mixed,
      supplied: Mixed,
      accepted: Mixed,
      expiresAt,
    }).index({ workspaceId: 1, policyId: 1, carrierId: 1 }, { unique: true }),
  },
  {
    name: 'Counter',
    schema: new Schema<Counter>({ _id: String, count: { type: Number, required }, expiresAt }),
  },
]);
