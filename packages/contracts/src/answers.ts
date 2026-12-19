import { z } from 'zod';

/**
 * The shape of a form's answers: question id to answer, with money in integer cents. The questions
 * depend on the carriers, so `merge` checks each answer against its question and treats one that does
 * not fit as unanswered. The limits are far above any real form; they only keep out junk.
 */
export const answersSchema = z
  .record(
    z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
    z.union([z.boolean(), z.int().min(0).max(1_000_000_000_00), z.string().max(100)]),
  )
  .refine((answers) => Object.keys(answers).length <= 100, 'Too many answers');
