import { z } from 'zod';

export interface Reply {
  text: string;
  milliseconds: number;
  inputTokens: number;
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
    completion_tokens_details: z.object({ reasoning_tokens: z.number().nullish() }).nullish(),
    cost: z.number().default(0),
  }),
});

// Longer than the app waits, so that a slow model is measured as slow and not as broken.
const TIMEOUT_MS = 120_000;
/** Stops a model that never finishes thinking from using up the budget. */
const MAX_OUTPUT_TOKENS = 16_000;

/**
 * Asks one model once, through OpenRouter. `model` is a slug with an optional thinking effort, e.g.
 * "mistralai/mistral-5-flash@low".
 */
export async function ask(
  apiKey: string,
  model: string,
  { system, input, schema }: { system: string; input: string; schema: object },
): Promise<Reply> {
  const [slug, effort] = model.split('@');
  const body = JSON.stringify({
    model: slug,
    ...(effort && { reasoning: { effort } }),
    max_tokens: MAX_OUTPUT_TOKENS,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: input },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema } },
    // Only providers that enforce the schema and do not keep the text to train on.
    provider: { require_parameters: true, data_collection: 'deny' },
  });

  for (let attempt = 1; ; attempt++) {
    const startedAt = performance.now();
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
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
    await new Promise((resolve) => setTimeout(resolve, attempt * 3_000));
  }
}
