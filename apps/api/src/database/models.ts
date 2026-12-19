/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
   Mongoose types a field's options as a class, but is meant to be given plain objects. */
import { MongooseModule } from '@nestjs/mongoose';
import type { Confirmed, Extracted, Origin } from '@parity/contracts';
import type { ItemId } from '@parity/coverage';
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
  origin: Origin;
  /** What was read. Never changed afterwards. */
  extracted: Extracted;
  /** What the agent confirmed, how and when. Only this counts as the policy. */
  confirmed: { [I in ItemId]?: Confirmed<I> };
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
        origin: { type: Mixed, required },
        extracted: { type: Mixed, required },
        confirmed: { type: Mixed, required },
        expiresAt,
      },
      { minimize: false }, // keeps `confirmed: {}`
      // A demo has each PDF once, also when two requests for it arrive together.
    ).index({ workspaceId: 1, sha256: 1 }, { unique: true }),
  },
  {
    name: 'Counter',
    schema: new Schema<Counter>({ _id: String, count: { type: Number, required }, expiresAt }),
  },
]);
