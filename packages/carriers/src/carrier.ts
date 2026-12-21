import type { catalogue, ItemId, Policy, Value } from '@parity/coverage';

import type { Condition, Question } from './questions.js';

/** Everything Parity knows about a carrier. It is plain data: no functions, no special cases. */
export interface Carrier {
  id: string;
  name: string;
  /** A condition refers to a question listed above it. Every carrier also asks `rents_premises`. */
  questions: readonly AskedQuestion[];
  /** Any condition met here means the carrier will not quote. */
  declines: readonly { when: Condition; reason: string }[];
  /** What every policy from this carrier says before endorsements. */
  cover: { readonly [I in ItemId]: Value<I> | FromAnswer<I> };
  endorsements: readonly Endorsement[];
  rating: Rating;
}

/** A question with a condition is a follow-up, and says to the agent why it is asked. */
export type AskedQuestion = { ask: Question } & (
  | { when?: never; because?: never }
  | { when: Condition; because: string }
);

/**
 * A limit in money that the client chooses by answering a question. An answer of 0 means no
 * coverage.
 */
type FromAnswer<I extends ItemId> = (typeof catalogue)[I] extends {
  type: 'money';
  better: 'higher';
}
  ? { status: 'from_answer'; question: string }
  : never;

export interface Endorsement {
  id: string;
  label: string;
  /** The values that replace the base coverage. */
  sets: Partial<Policy>;
  priceCents: number;
}

export interface Rating {
  baseCents: number;
  /** `cents` for each $1,000 of a money answer. */
  perThousand: readonly { label: string; question: string; cents: number }[];
  /** Percentages of the base and rates together. They add up; they do not compound. */
  adjustments: readonly { label: string; when: Condition; percent: number }[];
  /** The least this carrier charges before endorsements. */
  minimumCents: number;
}
