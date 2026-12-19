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
  /** Not recorded in the first runs. */
  cachedInputTokens: z.number().optional(),
  outputTokens: z.number(),
  thinkingTokens: z.number(),
  dollars: z.number(),
  /** Not recorded in the first runs. */
  retries: z.number().optional(),
});
const runSchema = z.object({
  /** With the thinking effort, e.g. "mistralai/mistral-5-flash@low". */
  model: z.string(),
  ranAt: z.string(),
  answers: z.array(answerSchema),
});

export type SavedAnswer = z.infer<typeof answerSchema>;
export type SavedRun = z.infer<typeof runSchema>;

const folder = new URL('../results/', import.meta.url);

/** One file for each run, so that nothing recorded is ever lost. */
export function saveRun(run: SavedRun): void {
  const name = `${run.model}_${run.ranAt}`.replace(/[^\w.-]+/g, '-');
  writeFileSync(new URL(`${name}.json`, folder), `${JSON.stringify(run, null, 2)}\n`);
}

/** Oldest first. */
export const savedRuns = (): SavedRun[] =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.json'))
    .map((name) => runSchema.parse(JSON.parse(readFileSync(new URL(name, folder), 'utf8'))))
    .toSorted((a, b) => a.ranAt.localeCompare(b.ranAt));
