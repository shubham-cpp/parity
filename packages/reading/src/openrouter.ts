import { z } from 'zod';

import { outputJsonSchema } from './claims.js';
import { ReaderError } from './reader.js';
import type { PolicyReader } from './reader.js';
import { instructions, numberedPages } from './request.js';

/** The only model the app uses, with the least thinking. docs/model-evals.md says why. */
export const MODEL = 'mistralai/mistral-5-flash';
export const EFFORT = 'low';
/** The slowest measured reading took about 21 seconds. */
const TIMEOUT_MS = 30_000;
/**
 * Thinking included. The longest measured answer had about 2,500. It bounds what one request can
 * cost, also when a model never finishes thinking.
 */
const MAX_OUTPUT_TOKENS = 16_000;

// https://openrouter.ai/docs/api/reference/overview, read on 2026-12-19.
export const openRouterUrl = 'https://openrouter.ai/api/v1/chat/completions';

/** The body of a request. The evals use it too, so they measure exactly what the app sends. */
export const chatRequest = (ask: {
  effort: string;
  system: string;
  input: string;
  schema: object;
}) => ({
  model: MODEL,
  reasoning: { effort: ask.effort },
  max_tokens: MAX_OUTPUT_TOKENS,
  messages: [
    { role: 'system', content: ask.system },
    { role: 'user', content: ask.input },
  ],
  response_format: {
    type: 'json_schema',
    json_schema: { name: 'answer', strict: true, schema: ask.schema },
  },
  // Only providers that enforce the schema and do not keep the text to train on.
  provider: { require_parameters: true, data_collection: 'deny' },
});

const replySchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({ content: z.string().nullish() }),
      }),
    )
    .min(1),
});
/** A request can also fail after OpenRouter has answered 200. */
const errorSchema = z.object({ error: z.object({ code: z.number() }) });

/** What one request used. Only numbers, so it is safe to log. */
const usageSchema = z
  .object({
    prompt_tokens: z.number(),
    completion_tokens: z.number(),
    prompt_tokens_details: z.object({ cached_tokens: z.number().nullish() }).nullish(),
    cost: z.number().nullish(),
  })
  .transform((usage) => ({
    inputTokens: usage.prompt_tokens,
    /** The part of the input that the provider still had, and charges less for. */
    cachedInputTokens: usage.prompt_tokens_details?.cached_tokens ?? undefined,
    outputTokens: usage.completion_tokens,
    dollars: usage.cost ?? undefined,
  }));
export type Usage = z.infer<typeof usageSchema>;

interface Options {
  timeoutMs?: number;
  /** Called for each answered request, unless the reply does not say what it used. */
  onUsage?: (usage: Usage) => void;
}

/** Reads policies with Mistral 5 Flash. It gets no tools, so it can only answer. */
export function openRouterReader(
  apiKey: string,
  { timeoutMs = TIMEOUT_MS, onUsage }: Options = {},
): PolicyReader {
  return {
    model: MODEL,
    async read(pages) {
      const json = await post(
        apiKey,
        timeoutMs,
        chatRequest({
          effort: EFFORT,
          system: instructions,
          input: numberedPages(pages),
          schema: outputJsonSchema,
        }),
      );
      const usage = z.object({ usage: usageSchema }).safeParse(json).data?.usage;
      if (usage) onUsage?.(usage);
      const error = errorSchema.safeParse(json);
      if (error.success) throw new ReaderError(`OpenRouter answered ${error.data.error.code}`);
      const choice = replySchema.safeParse(json).data?.choices[0];
      if (!choice) throw new ReaderError('OpenRouter answered in an unexpected form');
      if (choice.finish_reason === 'error') {
        throw new ReaderError('The model did not complete the reading');
      }
      // Empty or cut-off output is not valid JSON, so the caller asks again.
      return choice.message.content ?? '';
    },
  };
}

/** Errors name only the status: a reply can repeat policy text, and a cause could hold the key. */
async function post(
  apiKey: string,
  timeoutMs: number,
  body: ReturnType<typeof chatRequest>,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(openRouterUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return await response.json();
  } catch {
    throw new ReaderError('OpenRouter gave no usable answer in time');
  }
  throw new ReaderError(`OpenRouter answered ${response.status}`);
}
