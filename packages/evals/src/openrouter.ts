import { setTimeout as sleep } from 'node:timers/promises';

import { chatRequest, openRouterUrl } from '@parity/reading';
import { z } from 'zod';

export interface Reply {
  text: string;
  milliseconds: number;
  inputTokens: number;
  /** The part of the input that the provider still had from an earlier request. */
  cachedInputTokens: number;
  /** Includes the tokens spent on thinking. */
  outputTokens: number;
  thinkingTokens: number;
  dollars: number;
  /** Requests that the provider was too busy to answer before this one. */
  retries: number;
}

const replySchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({
    prompt_tokens: z.number(),
    completion_tokens: z.number(),
    prompt_tokens_details: z.object({ cached_tokens: z.number().nullish() }).nullish(),
    completion_tokens_details: z.object({ reasoning_tokens: z.number().nullish() }).nullish(),
    cost: z.number().default(0),
  }),
});

// Longer than the app waits, so that a slow model is measured as slow and not as broken.
const TIMEOUT_MS = 120_000;
/** Asks the app's model once, as the app does. Only the thinking effort can differ. */
export async function ask(
  apiKey: string,
  effort: string,
  prompt: { system: string; input: string; schema: object },
): Promise<Reply> {
  const body = JSON.stringify(chatRequest({ effort, ...prompt }));

  for (let attempt = 1; ; attempt++) {
    const startedAt = performance.now();
    const response = await fetch(openRouterUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    const milliseconds = Math.round(performance.now() - startedAt);
    if (response.ok) {
      const reply = replySchema.parse(JSON.parse(text));
      return {
        text: reply.choices[0]?.message.content ?? '',
        milliseconds,
        inputTokens: reply.usage.prompt_tokens,
        cachedInputTokens: reply.usage.prompt_tokens_details?.cached_tokens ?? 0,
        outputTokens: reply.usage.completion_tokens,
        thinkingTokens: reply.usage.completion_tokens_details?.reasoning_tokens ?? 0,
        dollars: reply.usage.cost,
        retries: attempt - 1,
      };
    }
    // A busy provider says nothing about the model, so it gets another chance.
    const busy = response.status === 429 || response.status >= 500;
    if (!busy || attempt === 3) {
      throw new Error(`OpenRouter answered ${response.status}: ${text.slice(0, 300)}`);
    }
    await sleep(attempt * 3_000);
  }
}
