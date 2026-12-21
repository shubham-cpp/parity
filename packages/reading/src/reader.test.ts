import { afterEach, describe, expect, it, vi } from 'vitest';

import { openRouterReader } from './openrouter.js';
import { readPolicy, ReaderError } from './reader.js';
import { outputWith, stated } from './test-claims.js';

const pages = ['Spoilage $50,000'];
const good = outputWith({ spoilage: stated('50000', 'Spoilage $50,000') });
const duplicate = JSON.stringify({
  items: Array.from({ length: 18 }, () => ({
    item: 'spoilage',
    status: 'unknown',
    value: null,
    page: null,
    quote: null,
  })),
});

describe('readPolicy', () => {
  it.for([
    ['text', 'Sure! Here is the policy.'],
    ['another shape', '{"items":[{"item":"spoilage"}]}'],
    ['a missing item', '{"items":[]}'],
    ['the same item again', duplicate],
    ['cut-off JSON', good.slice(0, -5)],
  ])('asks once more after invalid output: %s', async ([, bad = '']) => {
    const read = vi.fn<() => Promise<string>>().mockResolvedValueOnce(bad).mockResolvedValue(good);
    const { extracted, output } = await readPolicy({ model: 'test', read }, pages);
    expect(read).toHaveBeenCalledTimes(2);
    expect(output).toBe(good);
    expect(extracted.spoilage.value).toEqual({ status: 'stated', value: 50_000_00 });
  });

  it('gives up after the second invalid output', async () => {
    const read = vi.fn<() => Promise<string>>().mockResolvedValue('no');
    await expect(readPolicy({ model: 'test', read }, pages)).rejects.toThrow(ReaderError);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not repeat a request that failed', async () => {
    const read = vi.fn<() => Promise<string>>().mockRejectedValue(new ReaderError('429'));
    await expect(readPolicy({ model: 'test', read }, pages)).rejects.toThrow(ReaderError);
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('openRouterReader', () => {
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
  afterEach(() => fetchMock.mockReset());

  const reply = (content: string | null, finish_reason = 'stop') =>
    Response.json({ choices: [{ finish_reason, message: { role: 'assistant', content } }] });

  it('sends numbered pages and bounds the cost, the providers and the form of the answer', async () => {
    fetchMock.mockResolvedValue(reply(good));
    expect(await openRouterReader('key-1').read(['One', 'Two'])).toBe(good);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer key-1');
    const body = JSON.parse(init?.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: 'mistralai/mistral-5-flash',
      reasoning: { effort: 'low' },
      max_tokens: 16_000,
      messages: [
        { role: 'system' },
        { role: 'user', content: '=== Page 1 ===\nOne\n\n=== Page 2 ===\nTwo' },
      ],
      response_format: { type: 'json_schema', json_schema: { strict: true } },
      provider: { require_parameters: true, data_collection: 'deny' },
    });
    expect(body).not.toHaveProperty('tools');
  });

  it.for<[string, () => Response | Error, string]>([
    ['a status', () => new Response('Spoilage sk-1', { status: 402 }), 'OpenRouter answered 402'],
    [
      'an error after a 200',
      () => Response.json({ error: { code: 502, message: 'Spoilage sk-1' } }),
      'OpenRouter answered 502',
    ],
    ['a broken answer', () => reply('Spoilage', 'error'), 'The model did not complete the reading'],
    [
      'another form',
      () => Response.json({ choices: [], note: 'Spoilage' }),
      'OpenRouter answered in an unexpected form',
    ],
    ['no JSON', () => new Response('<html>Spoilage'), 'OpenRouter gave no usable answer in time'],
    [
      'no connection',
      () => new Error('Bearer sk-1 refused'),
      'OpenRouter gave no usable answer in time',
    ],
  ])('hides the details, which can hold policy text or the key: %s', async ([, answer, said]) => {
    const given = answer();
    if (given instanceof Error) fetchMock.mockRejectedValue(given);
    else fetchMock.mockResolvedValue(given);
    const error: unknown = await openRouterReader('sk-1')
      .read(pages)
      .catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(ReaderError);
    expect(error).toMatchObject({ message: said });
    expect((error as Error).cause).toBeUndefined();
  });

  it('passes on what a request used, and nothing else', async () => {
    const used = {
      prompt_tokens: 2800,
      completion_tokens: 900,
      prompt_tokens_details: { cached_tokens: 2048 },
      cost: 0.0004,
      note: 'Spoilage',
    };
    const choices = [{ message: { content: good } }];
    fetchMock.mockResolvedValue(Response.json({ choices, usage: used }));
    const onUsage = vi.fn();
    await openRouterReader('k', { onUsage }).read(pages);
    expect(onUsage.mock.calls).toEqual([
      [{ inputTokens: 2800, cachedInputTokens: 2048, outputTokens: 900, dollars: 0.0004 }],
    ]);
  });

  it.for([undefined, null, {}, { prompt_tokens: 'Spoilage' }])(
    'reads a policy as well when the usage is %j',
    async (usage) => {
      const choices = [{ message: { content: good } }];
      fetchMock.mockResolvedValue(Response.json({ choices, usage }));
      const onUsage = vi.fn();
      expect(await openRouterReader('k', { onUsage }).read(pages)).toBe(good);
      expect(onUsage).not.toHaveBeenCalled();
    },
  );

  it('asks again when the answer is empty or cut off', async () => {
    fetchMock.mockResolvedValueOnce(reply(null, 'length')).mockResolvedValueOnce(reply(good));
    expect((await readPolicy(openRouterReader('k'), pages)).output).toBe(good);
  });

  it('stops waiting after the time limit', async () => {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );
    await expect(openRouterReader('k', { timeoutMs: 20 }).read(pages)).rejects.toThrow(/in time/);
  });
});
