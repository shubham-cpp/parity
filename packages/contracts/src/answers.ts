import { z } from 'zod';

/** One billion dollars, for every amount that anybody enters. Far above any real one. */
export const maxCents = 1_000_000_000_00;
const questionIdSchema = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
const answerSchema = z.union([z.boolean(), z.int().min(0).max(maxCents), z.string().max(100)]);

const recordOf = <T extends z.ZodType>(value: T) =>
  z
    .record(questionIdSchema, value)
    .refine((answers) => Object.keys(answers).length <= 100, 'Too many answers');

/**
 * The shape of a form's answers: question id to answer, with money in integer cents. The questions
 * depend on the carriers, so `merge` checks each answer against its question and treats one that
 * does not fit as unanswered. The limits are far above any real form; they only keep out junk.
 */
export const answersSchema = recordOf(answerSchema);

/** Only the answers that changed. Null removes one. */
export const answerChangesSchema = recordOf(answerSchema.nullable());

/** What a client pays for a year, in cents. */
export const yearlyPriceSchema = z.int().min(1).max(maxCents);
