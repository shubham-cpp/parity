import { afterEach, describe, expect, it, vi } from 'vitest';
import { geminiReader } from './gemini.js';
import { readPolicy, ReaderError } from './reader.js';
import { outputWith, stated } from './test-claims.js';

const pages = ['Spoilage $50,000'];
const good = outputWith({ spoilage: stated('50000', 'Spoilage $50,000') });
const duplicate = JSON.stringify({
  items: Array<unknown>(18).fill({
    item: 'spoilage',
    status: 'unknown',
    value: null,
    page: null,
    quote: null,
  }),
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

describe('geminiReader', () => {
  const fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
  afterEach(() => fetchMock.mockReset());

  const reply = (text: string, status = 'completed') =>
    Response.json({
      status,
      steps: [
        { type: 'thought', summary: [] },
        { type: 'model_output', content: [{ type: 'text', text }] },
      ],
    });

  it('sends numbered pages, offers no tools and asks Google not to store them', async () => {
    fetchMock.mockResolvedValue(reply(good));
    expect(await geminiReader('key-1', 'model-1').read(['One', 'Two'])).toBe(good);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('key-1');
    const body = JSON.parse(init?.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: 'model-1',
      input: '=== Page 1 ===\nOne\n\n=== Page 2 ===\nTwo',
      response_format: { type: 'text', mime_type: 'application/json' },
      store: false,
    });
    expect(body).not.toHaveProperty('tools');
  });

  it('hides the details of a failure, which can repeat policy text', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"error":"Spoilage $50,000"}', { status: 429 }));
    await expect(geminiReader('k').read(pages)).rejects.toThrow(/^Gemini answered 429$/);
    fetchMock.mockResolvedValueOnce(new Response('<html>Spoilage'));
    await expect(geminiReader('k').read(pages)).rejects.toThrow(/^Gemini could not be reached/);
    fetchMock.mockResolvedValueOnce(reply('', 'failed'));
    await expect(geminiReader('k').read(pages)).rejects.toThrow(/did not complete/);
    fetchMock.mockResolvedValueOnce(Response.json({ candidates: [] }));
    await expect(geminiReader('k').read(pages)).rejects.toThrow(/unexpected form/);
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
    await expect(geminiReader('k', 'm', 20).read(pages)).rejects.toThrow(/in time/);
  });
});
