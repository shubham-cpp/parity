import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';

const answerSchema = z.object({
  caseId: z.string(),
  fingerprint: z.string(),
  /** The untouched output, so a result can be graded again without asking the model again. */
  output: z.string(),
  error: z.string().optional(),
  milliseconds: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  dollars: z.number(),
});
const resultSchema = z.object({
  model: z.string(),
  ranAt: z.string(),
  answers: z.array(answerSchema),
});

export type SavedAnswer = z.infer<typeof answerSchema>;
export type SavedResult = z.infer<typeof resultSchema>;

const folder = new URL('../results/', import.meta.url);

/** One file for each model. A new run replaces the last one; Git keeps the history. */
export function save(result: SavedResult): void {
  const file = `${result.model.replace(/[^\w.-]+/g, '_')}.json`;
  writeFileSync(new URL(file, folder), `${JSON.stringify(result, null, 2)}\n`);
}

export const savedResults = (): SavedResult[] =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .map((name) => resultSchema.parse(JSON.parse(readFileSync(new URL(name, folder), 'utf8'))));
