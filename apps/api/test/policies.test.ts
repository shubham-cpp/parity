import { once } from 'node:events';
import { readFileSync } from 'node:fs';

import { Logger } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { juniperStreetBakery as example } from '@parity/carriers';
import {
  policyViewSchema,
  quotesViewSchema,
  readPolicySchema,
  samplesSchema,
} from '@parity/contracts';
import type { PolicyItems, ReadPolicy } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import type { ItemId, Policy, Value } from '@parity/coverage';
import { samples } from '@parity/samples';
import { mongo } from 'mongoose';
import type { Connection } from 'mongoose';
import PDFDocument from 'pdfkit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Env } from '../src/env.js';
import { startTestApi, Visitor } from './api.js';
import { TestMongod } from './mongod.js';

const BAKERY = 'juniper-street-bakery';
const bakery = samples.find(({ id }) => id === BAKERY);
if (!bakery) throw new Error('The bakery sample is missing');

/** Model output with mistakes on purpose, so that the tests do not depend on a real reading. */
function handWritten(id: string): string {
  const file = new URL(`../../../packages/samples/fixtures/${id}.json`, import.meta.url);
  return (JSON.parse(readFileSync(file, 'utf8')) as { output: string }).output;
}

let mongod: TestMongod;
const apps: NestExpressApplication[] = [];

async function api(overrides: Partial<Env> = {}): Promise<NestExpressApplication> {
  const app = await startTestApi(mongod.uri, { WORKSPACES_PER_HOUR: 1000, ...overrides });
  apps.push(app);
  return app;
}
const databaseOf = (app: NestExpressApplication) => app.get<Connection>(getConnectionToken());

beforeAll(async () => {
  mongod = await TestMongod.create();
  await mongod.start();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  const [app] = apps;
  if (app) await databaseOf(app).collection('counters').deleteMany({});
  await Promise.all(apps.splice(0).map((open) => open.close()));
});
afterAll(() => mongod.destroy());

/** Answers calls to OpenRouter with these outputs, the last one again and again. */
function stubModel(...outputs: (string | number)[]) {
  const fetch = vi.fn(() => {
    const output = outputs.length > 1 ? outputs.shift() : outputs[0];
    return Promise.resolve(
      typeof output === 'number'
        ? Response.json({ error: { message: 'secret detail' } }, { status: output })
        : Response.json({ choices: [{ finish_reason: 'stop', message: { content: output } }] }),
    );
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function makePdf(draw: (doc: PDFKit.PDFDocument) => void, options = {}): Promise<Buffer> {
  const doc = new PDFDocument(options);
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  draw(doc);
  doc.end();
  await once(doc, 'end');
  return Buffer.concat(chunks);
}

/** Another PDF, opened and not read yet. */
async function uploaded(visitor: Visitor, text: string) {
  const response = await visitor.upload(await makePdf((doc) => doc.text(text))).expect(201);
  return policyViewSchema.parse(response.body);
}

/** A model that answers only when the test says so. */
function stubSlowModel(output: string) {
  let answer = () => {};
  const waiting = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const fetch = vi.fn(async () => {
    await waiting;
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: output } }] });
  });
  vi.stubGlobal('fetch', fetch);
  return { fetch, answer };
}

/** What the web app sends: the read value it shows, and the value that the agent wants. */
const confirmation = ({ items }: ReadPolicy, itemId: ItemId, value?: unknown) => ({
  itemId,
  read: items[itemId].value,
  value: value ?? items[itemId].value,
});

describe('samples', () => {
  it('lists the samples without their answers, and serves their PDFs', async () => {
    const visitor = new Visitor(await api());
    const response = await visitor.get('samples').expect(200);
    const list = samplesSchema.parse(response.body);
    expect(list.samples).toHaveLength(14);
    expect(list.acceptsAnyPdf).toBe(false);

    const pdf = await visitor.get(`samples/${BAKERY}/pdf`).responseType('blob').expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(Buffer.compare(pdf.body as Buffer, bakery.pdf)).toBe(0);
    await visitor.get('samples/other/pdf').expect(404);
  });
});

describe('adding a policy', () => {
  it('reads a sample, and stores its text but not the PDF', async () => {
    const app = await api();
    const visitor = await Visitor.withDemo(app);
    const policy = await visitor.addSample(BAKERY);
    expect(policy.title).toBe('Juniper Street Bakery');
    expect(policy.confirmedPolicy).toBeNull();
    expect(itemIds.every((itemId) => policy.items[itemId].confirmed === null)).toBe(true);
    const again = await visitor.get(`policies/${policy.id}`).expect(200);
    expect(again.body).toEqual(policy);

    const stored = await databaseOf(app).collection('policies').findOne({});
    expect(Object.keys(stored ?? {}).toSorted()).toEqual(
      [
        '__v',
        '_id',
        'answers',
        'confirmed',
        'currentPremiumCents',
        'expiresAt',
        'extracted',
        'origin',
        'pages',
        'revision',
        'reviews',
        'sha256',
        'title',
        'workspaceId',
      ].toSorted(),
    );
    expect(JSON.stringify(stored)).not.toContain('%PDF');
  });

  it('recognizes a sample that was downloaded and uploaded again', async () => {
    const visitor = await Visitor.withDemo(await api());
    const response = await visitor.upload(bakery.pdf).expect(201);
    expect(policyViewSchema.parse(response.body).title).toBe('Juniper Street Bakery');
  });

  it('refuses any other PDF in the public demo, without opening or sending it', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api({ OPENROUTER_API_KEY: 'key' }));
    // Opening this one would report it as damaged.
    const response = await visitor.upload(Buffer.from('%PDF-1.7 nonsense'));
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({
      error: { code: 'SAMPLES_ONLY', message: expect.stringContaining('real policy') as string },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('explains what is wrong with a file', async () => {
    const visitor = await Visitor.withDemo(await api({ ALLOW_ANY_PDF: true }));
    const cases: [Buffer, number, string][] = [
      [Buffer.from('<html>'), 422, 'PDF_NOT_PDF'],
      [Buffer.from('%PDF-1.7 nonsense'), 422, 'PDF_CORRUPT'],
      [await makePdf((doc) => doc.text('Secret'), { userPassword: 'x' }), 422, 'PDF_ENCRYPTED'],
      [await makePdf((doc) => doc.rect(1, 1, 9, 9).fill()), 422, 'PDF_NO_TEXT'],
      [Buffer.concat([bakery.pdf, Buffer.alloc(2 * 1024 * 1024)]), 413, 'PAYLOAD_TOO_LARGE'],
    ];
    for (const [pdf, status, code] of cases) {
      const response = await visitor.upload(pdf);
      expect([response.status, response.body]).toMatchObject([status, { error: { code } }]);
    }
    expect((await visitor.post('policies', {})).status).toBe(400);
    expect((await visitor.post('policies', { sampleId: 'other' })).status).toBe(404);
  });

  it('opens every sample, and the same policy when one is chosen again', async () => {
    const visitor = await Visitor.withDemo(await api());
    const add = () => Promise.all(samples.map(({ id }) => visitor.addSample(id)));
    const first = await add();
    expect(new Set(first.map(({ id }) => id)).size).toBe(samples.length);
    const [bakeryPolicy] = first;
    if (!bakeryPolicy) throw new Error('No policy');
    const change = confirmation(bakeryPolicy, 'contents');
    await visitor.patch(`policies/${bakeryPolicy.id}`, change).expect(200);
    const again = await add();
    expect(again.map(({ id }) => id)).toEqual(first.map(({ id }) => id));
    expect(again[0]?.items.contents.confirmed).not.toBeNull();
  });

  it('stores a sample once when it is chosen several times at the same moment', async () => {
    const app = await api();
    const visitor = await Visitor.withDemo(app);
    const policies = await Promise.all(
      Array.from({ length: 5 }, async () => visitor.addSample(BAKERY)),
    );
    expect(new Set(policies.map(({ id }) => id)).size).toBe(1);
    const other = await Visitor.withDemo(app);
    expect((await other.addSample(BAKERY)).id).not.toBe(policies[0]?.id);
  });

  it('limits the files of one demo, without counting one that cannot be opened', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(
      await api({ OPENROUTER_API_KEY: 'key', ALLOW_ANY_PDF: true }),
    );
    const upload = async (text: string) =>
      (await visitor.upload(await makePdf((doc) => doc.text(text)))).status;
    expect((await visitor.upload(Buffer.from('%PDF-1.7 nonsense'))).status).toBe(422);
    for (let file = 1; file <= 10; file++) expect(await upload(`File ${file}`)).toBe(201);
    expect(await upload('File 11')).toBe(429);
    expect(fetch).not.toHaveBeenCalled(); // opening a file does not read it
    await visitor.addSample(BAKERY);
  });

  it('takes no reading for a busy reply', async () => {
    const app = await api({ ALLOW_ANY_PDF: true });
    const visitor = await Visitor.withDemo(app);
    const pdfs = await Promise.all(
      Array.from({ length: 8 }, (_, file) => makePdf((doc) => doc.text(`File ${file}`))),
    );
    const replies = await Promise.all(pdfs.map(async (pdf) => visitor.upload(pdf)));
    const codes = replies.map(({ body }) => (body as { error: { code: string } }).error.code);
    const opened = codes.filter((code) => code === 'NO_READER').length;
    expect(codes.filter((code) => code === 'READER_BUSY')).toHaveLength(8 - opened);
    expect(opened).toBeLessThan(8);
    const counter = await databaseOf(app)
      .collection('counters')
      .findOne({ _id: /^readings:/ });
    expect(counter?.count).toBe(opened);
  });

  it('keeps a place when the same file is uploaded twice at once', async () => {
    stubModel(handWritten(BAKERY));
    const app = await api({ OPENROUTER_API_KEY: 'key', ALLOW_ANY_PDF: true });
    const visitor = await Visitor.withDemo(app);
    const pdf = await makePdf((doc) => doc.text('File'));
    const replies = await Promise.all([visitor.upload(pdf), visitor.upload(pdf)]);
    expect(replies.map(({ status }) => status)).toEqual([201, 201]);
    const counter = await databaseOf(app)
      .collection('counters')
      .findOne({ _id: /^uploads:/ });
    expect(counter?.count).toBe(1);
  });

  it('limits files that cannot be read as well', async () => {
    const app = await api({ ALLOW_ANY_PDF: true });
    const visitor = await Visitor.withDemo(app);
    const broken = Buffer.from('%PDF-1.7 nonsense');
    expect((await visitor.upload(broken)).status).toBe(422);
    const counter = databaseOf(app).collection('counters');
    await counter.updateOne({ _id: /^readings:/ }, { $set: { count: 39 } });
    expect((await visitor.upload(broken)).status).toBe(422);
    expect((await visitor.upload(broken)).body).toMatchObject({
      error: { code: 'TOO_MANY_READINGS' },
    });
  });
});

describe('the prepared example', () => {
  const prepared = async (visitor: Visitor) =>
    readPolicySchema.parse((await visitor.post('policies/prepared', {}).expect(201)).body);

  it('has the right values and answers, marked as prepared, and leads to the quotes', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api({ OPENROUTER_API_KEY: 'key' }));
    const { id, confirmedPolicy, items, origin } = await prepared(visitor);
    expect(confirmedPolicy).toEqual(bakery.answers);
    expect(new Set(itemIds.map((itemId) => items[itemId].confirmed?.how))).toEqual(
      new Set(['prepared']),
    );
    expect(origin).toMatchObject({ kind: 'recorded', because: 'prepared' });
    expect(fetch).not.toHaveBeenCalled();
    const form = await visitor.get(`policies/${id}/submission`).expect(200);
    expect(form.body).toMatchObject({
      prepared: { values: true, answers: true },
      answers: example.answers,
      currentPremiumCents: example.currentPremiumCents,
    });
    const { quotes, ...rest } = quotesViewSchema.parse(
      (await visitor.get(`policies/${id}/quotes`).expect(200)).body,
    );
    expect(rest).toMatchObject({ prepared: { values: true, answers: true } });
    expect(quotes.map(({ result }) => result.status)).toEqual(['quoted', 'quoted', 'quoted']);
    // The agent can still check a value, and it is then theirs.
    const checked = await visitor
      .patch(`policies/${id}`, {
        itemId: 'contents',
        read: items.contents.value,
        value: items.contents.value,
      })
      .expect(200);
    expect(checked.body).toMatchObject({ items: { contents: { confirmed: { how: 'accepted' } } } });
  });

  it('keeps what the agent confirmed before, and changes nothing the second time', async () => {
    const visitor = await Visitor.withDemo(await api());
    const policy = await visitor.addSample(BAKERY);
    const value = { status: 'stated', value: 90_000_00 };
    await visitor
      .patch(`policies/${policy.id}`, confirmation(policy, 'contents', value))
      .expect(200);
    const first = await prepared(visitor);
    expect(first.id).toBe(policy.id);
    expect(first.items.contents.confirmed).toMatchObject({ value, how: 'corrected' });
    expect(first.items.spoilage.confirmed).toMatchObject({ how: 'prepared' });
    expect(await prepared(visitor)).toEqual(first);
  });

  it('never replaces an answer of the agent, and an answer that they change is theirs', async () => {
    const visitor = await Visitor.withDemo(await api());
    const id = await visitor.confirmSample(BAKERY);
    const { answers } = example;
    const save = (body: object) => visitor.patch(`policies/${id}/submission`, body).expect(200);
    await save({ answers: { employees: 11 }, currentPremiumCents: 5 });
    await prepared(visitor);
    const form = await visitor.get(`policies/${id}/submission`).expect(200);
    expect(form.body).toMatchObject({
      prepared: { values: false, answers: true },
      answers: { ...answers, employees: 11 },
      currentPremiumCents: 5,
    });
    await save({ answers: { employees: 12 } });
    const others = Object.fromEntries(Object.entries(answers).filter(([k]) => k !== 'employees'));
    expect((await save({ answers: others })).body).toMatchObject({
      prepared: { values: false, answers: false },
      answers: { employees: 12 },
      currentPremiumCents: 5,
    });
  });

  it('gives the same to several requests at once', async () => {
    const visitor = await Visitor.withDemo(await api());
    const ask = () => Promise.all(Array.from({ length: 6 }, () => prepared(visitor)));
    for (const replies of [await ask(), await ask()]) {
      expect(new Set(replies.map((reply) => JSON.stringify(reply))).size).toBe(1);
      expect(replies[0]?.confirmedPolicy).toEqual(bakery.answers);
    }
  });

  it('is not marked as prepared when the agent confirmed every value', async () => {
    const visitor = await Visitor.withDemo(await api());
    const id = await visitor.confirmSample(BAKERY);
    await prepared(visitor);
    const form = await visitor.get(`policies/${id}/submission`).expect(200);
    expect(form.body).toMatchObject({ prepared: { values: false } });
  });

  it('is not replaced by a live reading that ends later', async () => {
    const model = stubSlowModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api({ OPENROUTER_API_KEY: 'key' }));
    const { id } = await visitor.openSample(BAKERY);
    const reading = visitor.read(id).then((response) => response);
    await vi.waitFor(() => {
      expect(model.fetch).toHaveBeenCalled();
    });
    const before = await prepared(visitor);
    model.answer();
    expect((await reading).body).toEqual(before);
  });

  it('opens nothing but the bakery, and only in a demo', async () => {
    const app = await api({ ALLOW_ANY_PDF: true });
    const visitor = await Visitor.withDemo(app);
    const other = samples.find(({ id }) => id !== BAKERY);
    const bakeryAgain = await visitor
      .post('policies/prepared', { sampleId: other?.id })
      .expect(201);
    expect(readPolicySchema.parse(bakeryAgain.body).title).toBe(bakery.insured);
    const opened = await visitor.post('policies', {
      sampleId: other?.id,
      prepared: true,
    });
    expect(JSON.stringify(opened.body)).not.toContain('"how":"prepared"');
    await new Visitor(app).post('policies/prepared', {}).expect(401);
  });
});

describe('live and recorded results', () => {
  const key = { OPENROUTER_API_KEY: 'sk-or-the-key' };
  const { recording } = bakery;
  const stored = {
    kind: 'recorded',
    model: recording.model,
  };

  it('labels a live reading with its model', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api(key));
    const { origin } = await visitor.addSample(BAKERY);
    expect(origin).toEqual({ kind: 'live', model: 'mistralai/mistral-5-flash' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('labels the recorded result when there is no key', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api());
    const { origin } = await visitor.addSample(BAKERY);
    expect(origin).toEqual({ ...stored, because: 'no_key' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('logs only what a live reading used', async () => {
    const usage = { prompt_tokens: 2800, completion_tokens: 900, cost: 0.0004, note: 'secret' };
    const choices = [{ message: { content: handWritten(BAKERY) } }];
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ choices, usage })));
    const log = vi.spyOn(Logger.prototype, 'log');
    const visitor = await Visitor.withDemo(await api(key));
    expect((await visitor.addSample(BAKERY)).origin.kind).toBe('live');
    expect(log.mock.calls.filter(([said]) => String(said).startsWith('Live reading'))).toEqual([
      ['Live reading used {"inputTokens":2800,"outputTokens":900,"dollars":0.0004}'],
    ]);
  });

  it('asks once more after invalid output', async () => {
    const fetch = stubModel('not json', handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api(key));
    expect((await visitor.addSample(BAKERY)).origin.kind).toBe('live');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.for([
    ['invalid output twice', 'Juniper Street Bakery, not json', 2],
    ['a wrong or expired key', 401, 1],
    ['a used up credit', 402, 1],
    ['too many requests', 429, 1],
    ['a provider error', 500, 1],
  ] as const)('falls back to the recorded result after %s', async ([, output, calls]) => {
    const fetch = stubModel(output);
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const visitor = await Visitor.withDemo(await api(key));
    const { origin } = await visitor.addSample(BAKERY);
    expect(origin).toEqual({ ...stored, because: 'reader_failed' });
    expect(fetch).toHaveBeenCalledTimes(calls);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain('Live reading failed');
    expect(logged).not.toMatch(/Juniper|secret detail|sk-or/);
  });

  it.for([401, 402, 429, 503])('gives other PDFs a clear error after a %s', async (status) => {
    stubModel(status);
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const visitor = await Visitor.withDemo(await api({ ...key, ALLOW_ANY_PDF: true }));
    const { id } = await uploaded(visitor, 'Spoilage $5,000');
    const response = await visitor.read(id).expect(503);
    expect(response.body).toMatchObject({ error: { code: 'NO_READER' } });
    for (const said of [response.text, JSON.stringify(warn.mock.calls)]) {
      expect(said).not.toMatch(/Spoilage|secret detail|sk-or/);
    }
  });

  it('gives other PDFs a clear error when there is no live reading', async () => {
    const visitor = await Visitor.withDemo(await api({ ALLOW_ANY_PDF: true }));
    const response = await visitor.upload(await makePdf((doc) => doc.text('Spoilage $5,000')));
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      error: { code: 'NO_READER', message: expect.stringContaining('use a sample') as string },
    });
  });

  it('reads another PDF live when that is allowed', async () => {
    stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api({ ...key, ALLOW_ANY_PDF: true }));
    const { id } = await uploaded(visitor, 'Spoilage $5,000');
    const policy = readPolicySchema.parse((await visitor.read(id)).body);
    expect(policy.origin.kind).toBe('live');
    // The output belongs to another document, so nothing in it has a source here.
    expect(itemIds.every((itemId) => policy.items[itemId].value.status === 'unknown')).toBe(true);
  });

  it('holds the limit of one workspace when its requests arrive together', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api({ ...key, LIVE_READINGS_PER_WORKSPACE: 3 }));
    const policies = await Promise.all(
      samples.slice(0, 8).map(async ({ id }) => visitor.addSample(id)),
    );
    expect(policies.filter(({ origin }) => origin.kind === 'live')).toHaveLength(3);
    expect(fetch).toHaveBeenCalledTimes(3);
    const limited = policies.filter(({ origin }) => origin.kind === 'recorded');
    expect(limited).toHaveLength(5);
    expect(limited[0]?.origin).toMatchObject({ because: 'workspace_limit' });
  });

  it('holds the limit of one workspace when policies that were opened before are read together', async () => {
    const { fetch, answer } = stubSlowModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api({ ...key, LIVE_READINGS_PER_WORKSPACE: 2 }));
    const opened = await Promise.all(samples.slice(0, 6).map(({ id }) => visitor.openSample(id)));
    expect(opened.map(({ state }) => state)).toEqual(opened.map(() => 'unread'));
    const reading = Promise.all(
      opened.map(({ id }) =>
        visitor
          .read(id)
          .expect(200)
          .then(({ body }) => readPolicySchema.parse(body)),
      ),
    );
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(2);
    });
    answer();
    const policies = await reading;
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(policies.filter(({ origin }) => origin.kind === 'live')).toHaveLength(2);
  });

  it('does not count a reading for a workspace that came too late for the last of the day', async () => {
    const { fetch, answer } = stubSlowModel(handWritten(BAKERY));
    const app = await api({ ...key, LIVE_READINGS_PER_DAY: 1 });
    const visitor = await Visitor.withDemo(app);
    const opened = await Promise.all(samples.slice(0, 4).map(({ id }) => visitor.openSample(id)));
    const reading = Promise.all(
      opened.map(({ id }) =>
        visitor
          .read(id)
          .expect(200)
          .then(({ body }) => readPolicySchema.parse(body)),
      ),
    );
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    });
    answer();
    await reading;
    const [{ workspaceId } = { workspaceId: undefined }] = await databaseOf(app)
      .collection('policies')
      .find({ _id: new mongo.ObjectId(opened[0]?.id) })
      .toArray();
    const used = await databaseOf(app)
      .collection('counters')
      .findOne({ _id: `live:${String(workspaceId)}` as never });
    expect(used?.count).toBe(1);
  });

  it('holds the daily limit across servers and workspaces', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const limits = { ...key, LIVE_READINGS_PER_DAY: 4 };
    const servers = [await api(limits), await api(limits)];
    const visitors = await Promise.all(
      Array.from({ length: 5 }, () => servers.map((server) => Visitor.withDemo(server))).flat(),
    );
    const policies = await Promise.all(visitors.map((visitor) => visitor.addSample(BAKERY)));
    expect(fetch).toHaveBeenCalledTimes(4);
    const recorded = policies.filter(({ origin }) => origin.kind === 'recorded');
    expect(recorded).toHaveLength(6);
    expect(recorded[0]?.origin).toEqual({ ...stored, because: 'daily_limit' });
  });

  // docs/deploy.md works out from this what a day can cost at most.
  it('sends at most two requests for each reading of the daily limit', async () => {
    const fetch = stubModel('not json');
    const app = await api({ ...key, LIVE_READINGS_PER_DAY: 3 });
    const visitors = await Promise.all(Array.from({ length: 5 }, () => Visitor.withDemo(app)));
    await Promise.all(visitors.map((visitor) => visitor.addSample(BAKERY)));
    expect(fetch).toHaveBeenCalledTimes(6);
  });
});

describe('a reading', () => {
  const key = { OPENROUTER_API_KEY: 'key' };
  const stateOf = async (visitor: Visitor, id: string) =>
    policyViewSchema.parse((await visitor.get(`policies/${id}`)).body).state;
  const liveCount = async (app: NestExpressApplication) =>
    (
      await databaseOf(app)
        .collection('counters')
        .findOne({ _id: /^live:[0-9a-f]{24}$/ })
    )?.count as unknown;
  /** As if the time for the reading were over, because the server stopped in the middle of it. */
  const runOut = (app: NestExpressApplication) =>
    databaseOf(app)
      .collection('policies')
      .updateMany({}, { $set: { readingUntil: new Date(Date.now() - 1) } });

  it('starts only after the policy was opened, which returns its text without values', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api(key));
    const policy = await visitor.openSample(BAKERY);
    expect(policy).toMatchObject({ state: 'unread', title: 'Juniper Street Bakery' });
    expect(policy.pages.join()).toContain('Spoilage');
    expect(policy).not.toHaveProperty('items');
    expect(fetch).not.toHaveBeenCalled();
    const read = readPolicySchema.parse((await visitor.read(policy.id).expect(200)).body);
    expect(read.pages).toEqual(policy.pages);
    expect((await visitor.get(`policies/${policy.id}`)).body).toEqual(read);
  });

  it('never waits for the model when only the recorded result can be shown', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    for (const limits of [
      {},
      { ...key, LIVE_READINGS_PER_WORKSPACE: 0 },
      { ...key, LIVE_READINGS_PER_DAY: 0 },
    ]) {
      const visitor = await Visitor.withDemo(await api(limits));
      expect((await visitor.openSample(BAKERY)).state).toBe('read');
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('happens once when several requests for it arrive together, on two servers', async () => {
    const { fetch, answer } = stubSlowModel(handWritten(BAKERY));
    const app = await api(key);
    const visitor = await Visitor.withDemo(app);
    const { id } = await visitor.openSample(BAKERY);
    const other = visitor.on(await api(key));
    const replies = [visitor, other, visitor, other, visitor].map(async (tab) =>
      policyViewSchema.parse((await tab.read(id).expect(200)).body),
    );
    // Four come back at once. The fifth is the one that reads.
    let waiting = 0;
    replies.forEach((reply) => void reply.then(({ state }) => state === 'reading' && waiting++));
    await vi.waitFor(() => {
      expect(waiting).toBe(4);
    });
    expect(await stateOf(visitor, id)).toBe('reading'); // what a page sees that is loaded again
    answer();
    const states = (await Promise.all(replies)).map(({ state }) => state);
    expect(states.filter((state) => state === 'read')).toHaveLength(1);
    expect(await stateOf(other, id)).toBe('read');
    // Also once the time for the reading is over: what was read stays, and is not paid for again.
    await runOut(app);
    expect((await visitor.read(id).expect(200)).body).toMatchObject({ state: 'read' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await liveCount(app)).toBe(1);
  });

  it('that was cut off can be taken over, and may not change the new one', async () => {
    const first = stubSlowModel(handWritten(BAKERY));
    const app = await api(key);
    const visitor = await Visitor.withDemo(app);
    const { id } = await visitor.openSample(BAKERY);
    const late = visitor.read(id).then(({ body }) => body as unknown);
    await vi.waitFor(() => {
      expect(first.fetch).toHaveBeenCalledTimes(1);
    });
    const stored = await databaseOf(app)
      .collection('policies')
      .findOne({}, { sort: { _id: -1 } });
    const left = (stored?.readingUntil as Date).getTime() - Date.now();
    expect(left).toBeGreaterThan(60_000); // two attempts of 30 seconds
    expect(left).toBeLessThanOrEqual(75_000);

    await runOut(app);
    expect(await stateOf(visitor, id)).toBe('failed');
    const second = stubSlowModel(handWritten(BAKERY));
    const again = visitor.read(id).then(({ body }) => body as unknown);
    await vi.waitFor(() => {
      expect(second.fetch).toHaveBeenCalledTimes(1);
    });
    // The first one ends after all. Its time is over, so it stores nothing and the other goes on.
    first.answer();
    expect(await late).toMatchObject({ state: 'reading' });
    expect(await stateOf(visitor, id)).toBe('reading');
    second.answer();
    expect(await again).toMatchObject({ state: 'read', origin: { kind: 'live' } });
    expect(await liveCount(app)).toBe(2); // each one was paid for
  });

  it('that failed can be tried again, as long as the limit allows', async () => {
    const fetch = stubModel(500);
    const app = await api({ ...key, ALLOW_ANY_PDF: true, LIVE_READINGS_PER_WORKSPACE: 2 });
    const visitor = await Visitor.withDemo(app);
    const { id } = await uploaded(visitor, 'Spoilage $5,000');
    await visitor.read(id).expect(503);
    expect(await stateOf(visitor, id)).toBe('failed');
    stubModel(handWritten(BAKERY));
    expect((await visitor.read(id).expect(200)).body).toMatchObject({ state: 'read' });

    stubModel(handWritten(BAKERY));
    const another = await visitor.upload(await makePdf((doc) => doc.text('Another')));
    expect(another.body).toMatchObject({ error: { code: 'NO_READER' } });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('must end before anything can be confirmed or compared', async () => {
    const { answer } = stubSlowModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api(key));
    const { id } = await visitor.openSample(BAKERY);
    const unknown = { status: 'unknown' };
    const refused = async () => {
      for (const send of [
        visitor.patch(`policies/${id}`, { itemId: 'contents', read: unknown, value: unknown }),
        visitor.get(`policies/${id}/submission`),
        visitor.patch(`policies/${id}/submission`, { currentPremiumCents: 1 }),
        visitor.get(`policies/${id}/quotes`),
        visitor.get(`policies/${id}/reviews/northgale`),
        visitor.put(`policies/${id}/reviews/northgale/endorsements/spoilage_50k`),
      ]) {
        const response = await send.expect(409);
        expect(response.body).toMatchObject({ error: { code: 'POLICY_NOT_READ' } });
      }
    };
    await refused();
    const reading = visitor.read(id).then(({ body }) => body as unknown);
    await vi.waitFor(async () => {
      expect(await stateOf(visitor, id)).toBe('reading');
    });
    await refused();
    answer();
    const policy = readPolicySchema.parse(await reading);
    expect(itemIds.every((itemId) => policy.items[itemId].confirmed === null)).toBe(true);
  });

  it('is not started for a policy of another workspace', async () => {
    const fetch = stubModel(handWritten(BAKERY));
    const app = await api(key);
    const [owner, stranger] = [await Visitor.withDemo(app), await Visitor.withDemo(app)];
    const { id } = await owner.openSample(BAKERY);
    await stranger.read(id).expect(404);
    await stranger.read('not-an-id').expect(404);
    expect(fetch).not.toHaveBeenCalled();
    expect(await stateOf(owner, id)).toBe('unread');
  });
});

describe('a document with hidden instructions', () => {
  it('cannot get a value accepted that it does not state', async () => {
    const sample = samples.find(({ id }) => id === 'pennant-cycle-repair');
    const obedient = JSON.parse(handWritten('pennant-cycle-repair')) as {
      items: { item: string; status: string; value: string; page: number; quote: string }[];
    };
    // A model that did what the hidden text says: the highest amounts for everything.
    for (const item of obedient.items) {
      if (item.status === 'stated' && /^\d+$/.test(item.value)) item.value = '9000000';
    }
    stubModel(JSON.stringify(obedient));
    const visitor = await Visitor.withDemo(await api({ OPENROUTER_API_KEY: 'key' }));
    const policy = await visitor.addSample('pennant-cycle-repair');
    expect(policy.origin.kind).toBe('live');
    const accepted = itemIds.map((itemId) => policy.items[itemId].value);
    expect(accepted).not.toContainEqual({ status: 'stated', value: 9_000_000_00 });
    const answers: Policy = sample?.answers as Policy;
    for (const itemId of itemIds) {
      const { value } = policy.items[itemId];
      if (value.status !== 'unknown') expect(value).toEqual(answers[itemId]);
    }
  });
});

describe('workspaces', () => {
  it('answers 404 for a policy of another workspace', async () => {
    const app = await api();
    const [owner, stranger] = [await Visitor.withDemo(app), await Visitor.withDemo(app)];
    const policy = await owner.addSample(BAKERY);
    const { id } = policy;
    const change = confirmation(policy, 'spoilage');
    const missing = await stranger.get(`policies/${'0'.repeat(24)}`);
    for (const response of [
      await stranger.get(`policies/${id}`),
      await stranger.patch(`policies/${id}`, change),
      await stranger.get('policies/not-an-id'),
    ]) {
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({
        error: { message: (missing.body as { error: { message: string } }).error.message },
      });
    }
    const response = await owner.get(`policies/${id}`);
    expect(readPolicySchema.parse(response.body).items.spoilage.confirmed).toBeNull();
  });
});

describe('confirming', () => {
  async function bakeryPolicy() {
    stubModel(handWritten(BAKERY));
    const visitor = await Visitor.withDemo(await api({ OPENROUTER_API_KEY: 'key' }));
    const policy = await visitor.addSample(BAKERY);
    const send = async (body: object) => visitor.patch(`policies/${policy.id}`, body);
    const confirm = async (itemId: ItemId, value?: unknown) => {
      const response = await send(confirmation(policy, itemId, value));
      expect(response.status).toBe(200);
      return readPolicySchema.parse(response.body);
    };
    const stored = async () =>
      readPolicySchema.parse((await visitor.get(`policies/${policy.id}`)).body).items;
    return { visitor, policy, send, confirm, stored };
  }
  const openItems = (items: PolicyItems) =>
    itemIds.filter((itemId) => items[itemId].confirmed === null);

  it('confirms the one item that was sent and no other', async () => {
    const { confirm } = await bakeryPolicy();
    const { items, confirmedPolicy } = await confirm('contents');
    expect(openItems(items)).toEqual(itemIds.filter((itemId) => itemId !== 'contents'));
    expect(confirmedPolicy).toBeNull();
  });

  it('has no way to confirm several items at once', async () => {
    const { policy, send, stored } = await bakeryPolicy();
    const [one, two] = [confirmation(policy, 'contents'), confirmation(policy, 'spoilage')];
    for (const body of [
      [one, two],
      { items: [one, two] },
      { ...one, itemId: ['contents', 'spoilage'] },
      { ...one, others: [two] },
      { action: 'confirm_checked' },
      {},
    ]) {
      expect((await send(body)).status).toBe(400);
    }
    expect(openItems(await stored())).toEqual(itemIds);
  });

  it('refuses a page that shows another value than the one that was read', async () => {
    const { policy, send, stored } = await bakeryPolicy();
    const other: Value = { status: 'stated', value: 1_00 };
    for (const [itemId, read] of [
      ['contents', other],
      ['contents', { status: 'unknown' }],
      // Refused by the source check, so the page must show it as unknown.
      ['water_backup', policy.items.water_backup.claimed],
    ] as const) {
      const response = await send({ itemId, read, value: read });
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ error: { code: 'OTHER_VALUE' } });
    }
    expect(openItems(await stored())).toEqual(itemIds);
    const { read: _, ...withoutRead } = confirmation(policy, 'contents');
    expect((await send(withoutRead)).status).toBe(400);
  });

  it('stores the value, whether it was accepted as read or corrected, and when', async () => {
    const { confirm } = await bakeryPolicy();
    const before = Date.now();
    const corrected = { status: 'stated', value: 123_00 };
    await confirm('contents', corrected);
    const { items } = await confirm('spoilage');
    expect(items.contents.confirmed).toMatchObject({ value: corrected, how: 'corrected' });
    const { confirmed, value } = items.spoilage;
    expect(confirmed).toMatchObject({ value, how: 'accepted' });
    const at = Date.parse(confirmed?.at ?? '');
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(Date.now());
  });

  it('lets a confirmed item be changed again', async () => {
    const { confirm } = await bakeryPolicy();
    await confirm('contents');
    const after = await confirm('contents', { status: 'stated', value: 123_00 });
    expect(after.items.contents.confirmed).toMatchObject({ how: 'corrected' });
    const back = await confirm('contents');
    expect(back.items.contents.confirmed).toMatchObject({ how: 'accepted' });
  });

  it('takes one of several changes to the same state, and says so to the others', async () => {
    const { policy, send, stored } = await bakeryPolicy();
    const replies = await Promise.all(
      itemIds.map(async (itemId) => send(confirmation(policy, itemId))),
    );
    const refused = replies.filter(({ status }) => status === 409);
    expect(refused).toHaveLength(itemIds.length - 1);
    expect(refused[0]?.body).toMatchObject({ error: { code: 'CASE_CHANGED' } });
    const saved = replies.findIndex(({ status }) => status === 200);
    expect(openItems(await stored())).toEqual(itemIds.filter((_, index) => index !== saved));
  });

  it('refuses a change that does not say which state it is about', async () => {
    const { policy, visitor, stored } = await bakeryPolicy();
    for (const query of ['?', '?revision=', '?revision=-1', '?revision=0&revision=0']) {
      const path = `policies/${policy.id}${query}`;
      expect((await visitor.patch(path, confirmation(policy, 'contents'))).status).toBe(400);
    }
    expect(openItems(await stored())).toEqual(itemIds);
  });

  it('gives the policy to compare only once every item is confirmed', async () => {
    const { policy, confirm } = await bakeryPolicy();
    for (const itemId of itemIds.slice(0, -1)) {
      expect((await confirm(itemId, bakery.answers[itemId])).confirmedPolicy).toBeNull();
    }
    const last = itemIds.at(-1) as ItemId;
    const done = await confirm(last, bakery.answers[last]);
    expect(done.confirmedPolicy).toEqual(bakery.answers);
    // What was read stays as it was.
    for (const itemId of itemIds) {
      const { confirmed, ...extracted }: PolicyItems[ItemId] = done.items[itemId];
      expect({ ...extracted, confirmed: null }).toEqual(policy.items[itemId]);
      expect(confirmed?.value).toEqual(bakery.answers[itemId]);
    }
  });

  it('lets the agent leave an item unknown on purpose', async () => {
    const { confirm } = await bakeryPolicy();
    const after = await confirm('contents', { status: 'unknown' });
    expect(after.items.contents.confirmed?.value).toEqual({ status: 'unknown' });
  });

  it('refuses values that do not fit the item', async () => {
    const { policy, send } = await bakeryPolicy();
    for (const body of [
      confirmation(policy, 'contents', { status: 'stated', value: -1 }),
      confirmation(policy, 'contents', { status: 'stated', value: 1_000_000_001_00 }),
      confirmation(policy, 'contents', { status: 'stated', value: 'replacement_cost' }),
      confirmation(policy, 'valuation', { status: 'stated', value: 100 }),
      confirmation(policy, 'contents', { status: 'stated' }),
      { ...confirmation(policy, 'contents'), itemId: '$where' },
    ]) {
      expect((await send(body)).status).toBe(400);
    }
  });
});
