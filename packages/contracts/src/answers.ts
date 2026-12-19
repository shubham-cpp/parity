import { z } from 'zod';

/**
 * The shape of a form's answers: question id to answer, with money in integer cents. The questions
 * depend on the carriers, so `merge` checks each answer against its question and treats one that does
 * not fit as unanswered.
 */
export const answersSchema = z.record(
  z.string(),
  z.union([z.boolean(), z.int().nonnegative(), z.string()]),
);
