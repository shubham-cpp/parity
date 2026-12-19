/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
   Mongoose types a field's options as a class, but is meant to be given plain objects. */
import { MongooseModule } from '@nestjs/mongoose';
import type { Confirmed, Extracted, Origin, Snapshot } from '@parity/contracts';
import type { Answers } from '@parity/carriers';
import type { ItemId, Review, Signature, Value } from '@parity/coverage';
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
  /**
   * What the prepared example filled in and the agent did not change since: ids of questions, and
   * `currentPremiumCents`. Missing without it.
   */
  preparedAnswers?: string[];
  /** By carrier id. A carrier that nothing was decided about is missing. */
  reviews: Record<string, Decisions>;
  /** What is out with the client. While it is there, nothing above can change. */
  offer?: StoredOffer;
  /** Every offer that the client sent back and the agent then took back, oldest first. */
  refusals?: Refusal[];
  /** Goes up by one with every change to `confirmed` and what follows it, except a first opening. */
  revision: number;
  expiresAt: Date;
}

/**
 * The number of the format of `StoredOffer`. Raise it whenever an offer of the release before could no
 * longer be read, signed or bound as it is stored. Such an offer is then `isOutdated`. Nothing is
 * converted, because the client answers exactly what they were shown.
 */
export const OFFER_FORMAT = 2;

/** Whether another release stored this in a format of its own. Its snapshot must not be read then. */
export const isOutdated = ({ format }: StoredOffer) => format !== OFFER_FORMAT;

export interface StoredOffer {
  /** Missing in the offers of the first release that had any. */
  format?: number;
  /** SHA-256 of the secret in the client's link. */
  tokenHash: string;
  /** What the client was shown. It never changes, not even when a release changes the rates. */
  snapshot: Snapshot;
  openedAt?: Date;
  /** The client either signs or sends it back, once. */
  signature?: Signature & { at: Date; acknowledged: ItemId[] };
  sentBack?: { items: ItemId[]; note: string | null; at: Date };
  bound?: { policyNumber: string; at: Date };
}

/** What is kept of an offer that the client sent back. */
export interface Refusal {
  carrier: Snapshot['carrier'];
  /** What the client does not want to give up, in the words of that offer. */
  items: { itemId: ItemId; label: string; was: string }[];
  note: string | null;
  at: Date;
  /** Of everything in that offer that the client could agree to. See `contentOf`. */
  content: string;
  /** What the agent wrote in that offer. */
  message: string | null;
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
        preparedAnswers: { type: [String], default: undefined },
        reviews: { type: Mixed, required },
        offer: Mixed,
        refusals: Mixed,
        revision: { type: Number, required },
        expiresAt,
      },
      { minimize: false }, // keeps `{}`
    )
      // A demo has each PDF once, also when two requests for it arrive together.
      .index({ workspaceId: 1, sha256: 1 }, { unique: true })
      // Finds the offer of a link.
      .index({ 'offer.tokenHash': 1 }, { unique: true, sparse: true }),
  },
  {
    name: 'Counter',
    schema: new Schema<Counter>({ _id: String, count: { type: Number, required }, expiresAt }),
  },
]);
