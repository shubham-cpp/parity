import { z } from 'zod';
import { outputJsonSchema } from './claims.js';
import { ReaderError, type PolicyReader } from './reader.js';
import { instructions, numberedPages } from './request.js';

export const defaultModel = 'gemini-3.5-flash-lite';

// https://ai.google.dev/gemini-api/docs/structured-output, read on 2026-12-19.
const endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const TIMEOUT_MS = 30_000;

const replySchema = z.object({
  status: z.string(),
  steps: z.array(
    z.object({
      type: z.string(),
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
    }),
  ),
});

export function geminiReader(
  apiKey: string,
  model = defaultModel,
  timeoutMs = TIMEOUT_MS,
): PolicyReader {
  return {
    model,
    async read(pages) {
      const reply = await post(apiKey, timeoutMs, {
        model,
        system_instruction: instructions,
        input: numberedPages(pages),
        response_format: { type: 'text', mime_type: 'application/json', schema: outputJsonSchema },
        // Google keeps interactions by default. There are no tools, so the model can only answer.
        store: false,
      });
      const { status, steps } = reply;
      // `incomplete` is cut-off output. It is not valid JSON, so the caller asks again.
      if (status !== 'completed' && status !== 'incomplete') {
        throw new ReaderError('Gemini did not complete the reading');
      }
      return steps
        .filter(({ type }) => type === 'model_output')
        .flatMap(({ content }) => content ?? [])
        .map(({ text }) => text ?? '')
        .join('');
    },
  };
}

async function post(apiKey: string, timeoutMs: number, body: object) {
  let response: Response;
  let json: unknown;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    json = await response.json();
  } catch {
    // The cause is left out: it could hold part of the reply.
    throw new ReaderError('Gemini could not be reached in time');
  }
  if (!response.ok) throw new ReaderError(`Gemini answered ${response.status}`);
  const reply = replySchema.safeParse(json);
  if (!reply.success) throw new ReaderError('Gemini answered in an unexpected form');
  return reply.data;
}
