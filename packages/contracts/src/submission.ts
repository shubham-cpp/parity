import { z } from 'zod';

import { answerChangesSchema, answersSchema, yearlyPriceSchema } from './answers.js';
import { anyValueSchema, itemIdSchema } from './coverage.js';
import { revisionSchema, sentSchema } from './policy.js';

/** What every page after the policy check starts with. */
export const policyRefSchema = z.strictObject({
  policyId: z.string(),
  revision: revisionSchema,
  title: z.string(),
  expiresAt: z.iso.datetime(),
  sent: sentSchema,
  /** What the client pays now for a year. Null when the agent has not said. */
  currentPremiumCents: yearlyPriceSchema.nullable(),
  /** What the prepared example still has from the demo itself, and not from the agent. */
  prepared: z.strictObject({ values: z.boolean(), answers: z.boolean() }),
  /** Whether a carrier still needs an answer. True until the policy is confirmed. */
  needsAnswers: z.boolean(),
});
export type PolicyRef = z.infer<typeof policyRefSchema>;

export const carrierNameSchema = z.strictObject({ id: z.string(), name: z.string() });
export type CarrierName = z.infer<typeof carrierNameSchema>;

const questionBase = {
  id: z.string(),
  text: z.string(),
  /** Ids of the carriers that need the answer. */
  neededBy: z.array(z.string()),
  /** What the confirmed policy says about the same thing. Never used as the answer. */
  hint: z
    .strictObject({
      itemId: itemIdSchema,
      value: anyValueSchema,
      /** Whether the question asks for this same amount, so that the agent may take it over. */
      isSameAmount: z.boolean(),
    })
    .nullable(),
  /** The id of the chapter it is asked in. */
  chapter: z.string(),
  /** The question in this form whose answer brought this one up, and the reason in words. */
  followUp: z.strictObject({ question: z.string(), because: z.string() }).nullable(),
};

/** One question to show. The web app knows these types, and no question or chapter by name. */
export const questionSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...questionBase, type: z.enum(['yes_no', 'money', 'count']) }),
  z.strictObject({
    ...questionBase,
    type: z.literal('choice'),
    options: z.array(z.strictObject({ value: z.string(), label: z.string() })),
  }),
]);
export type FormQuestion = z.infer<typeof questionSchema>;

/** `GET /policies/:id/submission` */
export const submissionViewSchema = policyRefSchema.extend({
  carriers: z.array(carrierNameSchema),
  /** The parts of the form that ask something now, in order. */
  chapters: z.array(z.strictObject({ id: z.string(), title: z.string() })),
  /** What to ask now. It changes with the answers. */
  questions: z.array(questionSchema),
  /** Every stored answer, also those to questions that are not asked now. */
  answers: answersSchema,
  /** What the current policy's text gives as its yearly price. Only a hint beside that question. */
  printedPremiumCents: yearlyPriceSchema.nullable(),
  /** Made-up answers, only for the sample business that has them. */
  example: z
    .strictObject({ answers: answersSchema, currentPremiumCents: yearlyPriceSchema })
    .nullable(),
});
export type SubmissionView = z.infer<typeof submissionViewSchema>;

/** `PATCH /policies/:id/submission`. What is left out stays as it is. Null removes a value. */
export const saveSubmissionSchema = z
  .strictObject({
    answers: answerChangesSchema.optional(),
    currentPremiumCents: yearlyPriceSchema.nullable().optional(),
  })
  .refine(
    ({ answers = {}, currentPremiumCents }) =>
      Object.keys(answers).length > 0 || currentPremiumCents !== undefined,
    'There is nothing to save',
  );
export type SaveSubmission = z.infer<typeof saveSubmissionSchema>;
