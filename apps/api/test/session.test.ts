import { createHash } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { getConnectionToken } from '@nestjs/mongoose';
import { currentDemoSchema, readPolicySchema } from '@parity/contracts';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestApi, Visitor } from './api.js';
import { TestMongod } from './mongod.js';

let mongod: TestMongod;
let app: NestExpressApplication;
let database: Connection;

beforeAll(async () => {
  mongod = await TestMongod.create();
  await mongod.start();
  app = await startTestApi(mongod.uri, { WORKSPACES_PER_HOUR: 5 });
  database = app.get<Connection>(getConnectionToken());
});
afterAll(async () => {
  await app.close();
  await mongod.destroy();
});
// `deleteMany` keeps the indexes, which the API makes only once.
beforeEach(async () => {
  for (const name of [...collections, 'counters']) {
    await database.collection(name).deleteMany({});
  }
});

/** Everything that belongs to a workspace. */
const collections = ['workspaces', 'policies'];

const cookieOf = (response: request.Response) => response.get('Set-Cookie')?.[0] ?? '';

describe('starting a demo', () => {
  it('sets a cookie that scripts and other sites cannot use', async () => {
    const cookie = cookieOf(await new Visitor(app).startDemo());
    expect(cookie).toMatch(/^__Host-session=[\w-]{43};/);
    for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=86400']) {
      expect(cookie).toContain(attribute);
    }
    expect(cookie).not.toContain('Domain');
  });

  it('drops only `Secure` for local http', async () => {
    const local = await startTestApi(mongod.uri, { INSECURE_COOKIE: true });
    try {
      const cookie = cookieOf(await new Visitor(local).startDemo());
      expect(cookie).toMatch(/^session=/);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).not.toContain('Secure');
      await (await Visitor.withDemo(local)).addSample('juniper-street-bakery');
    } finally {
      await local.close();
    }
  });

  it('stores only a hash of the token', async () => {
    const token = /=([\w-]+);/.exec(cookieOf(await new Visitor(app).startDemo()))?.[1] ?? '';
    const stored = await database.collection('workspaces').findOne({});
    expect(stored?.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it('continues the demo that is running', async () => {
    const visitor = await Visitor.withDemo(app);
    const again = await visitor.startDemo();
    expect(cookieOf(again)).toBe('');
    expect(await database.collection('workspaces').countDocuments()).toBe(1);
  });

  it('holds the hourly limit when many arrive at once', async () => {
    const responses = await Promise.all(
      Array.from({ length: 20 }, async () => new Visitor(app).startDemo()),
    );
    const statuses = responses.map(({ status }) => status);
    expect(statuses.filter((status) => status === 201)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(15);
    expect(await database.collection('workspaces').countDocuments()).toBe(5);
  });

  it('refuses a request that another site sent', async () => {
    for (const site of ['cross-site', 'same-site', 'none']) {
      const response = await new Visitor(app).startDemo().set('Sec-Fetch-Site', site);
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ error: { code: 'CROSS_SITE' } });
    }
    await new Visitor(app).startDemo().set('Sec-Fetch-Site', 'same-origin').expect(201);
  });

  it('refuses a change that another site sent', async () => {
    const visitor = await Visitor.withDemo(app);
    const { id, items } = await visitor.addSample('juniper-street-bakery');
    const { value } = items.contents;
    for (const send of [
      visitor.patch(`policies/${id}`, { itemId: 'contents', read: value, value }),
      visitor.startFresh(),
      visitor.post('policies', { sampleId: 'juniper-street-bakery' }),
      visitor.read(id),
      visitor.patch(`policies/${id}/submission`, { currentPremiumCents: 1 }),
      visitor.put(`policies/${id}/reviews/northgale/endorsements/spoilage_50k`),
      visitor.delete(`policies/${id}/reviews/northgale/acceptances/spoilage`),
      visitor.post(`policies/${id}/offer?revision=0`, { carrierId: 'northgale' }),
      visitor.post(`policies/${id}/offer/binding?revision=0`, {}),
      visitor.delete(`policies/${id}/offer`),
      visitor.post('client-offer', {}),
      visitor.post('client-offer/signature', {}),
      visitor.post('client-offer/refusal', {}),
    ]) {
      await send.set('Sec-Fetch-Site', 'cross-site').expect(403);
    }
    const policy = readPolicySchema.parse((await visitor.get(`policies/${id}`)).body);
    expect(policy.items.contents.confirmed).toBeNull();
  });
});

describe('a fresh demo', () => {
  const bakery = { sampleId: 'juniper-street-bakery' };
  const workspaces = () => database.collection('workspaces').countDocuments();
  const running = async (visitor: Visitor) =>
    currentDemoSchema.parse((await visitor.get('demo').expect(200)).body).demo;

  it('starts empty beside the old one, which nobody can reach any more', async () => {
    const visitor = await Visitor.withDemo(app);
    const { id } = await visitor.addSample(bakery.sampleId);
    const old = visitor.on(app);
    expect(await running(visitor)).toMatchObject({ isEmpty: false });
    expect(cookieOf(await visitor.startFresh().expect(201))).toMatch(/^__Host-session=/);
    expect(await running(visitor)).toMatchObject({ isEmpty: true });
    await visitor.get(`policies/${id}`).expect(404);
    // The same bakery again, which one demo has only once.
    expect((await visitor.addSample(bakery.sampleId)).id).not.toBe(id);
    // Nothing of the old one was deleted or changed.
    await old.get(`policies/${id}`).expect(200);
  });

  it('costs nothing again and again', async () => {
    const visitor = await Visitor.withDemo(app);
    for (let time = 0; time < 8; time++) {
      expect(cookieOf(await visitor.startFresh().expect(201))).toBe('');
    }
    await visitor.addSample(bakery.sampleId);
    for (let time = 0; time < 8; time++) await visitor.startFresh().expect(201);
    expect(await workspaces()).toBe(2);
  });

  it('keeps the limit for new demos', async () => {
    const visitor = await Visitor.withDemo(app);
    await visitor.addSample(bakery.sampleId);
    await database
      .collection('counters')
      .updateMany({ _id: /^workspaces/ }, { $set: { count: 5 } });
    const response = await visitor.startFresh();
    expect(response.status).toBe(429);
    // And the visitor still has the demo they had.
    expect(cookieOf(response)).toBe('');
    expect(await running(visitor)).toMatchObject({ isEmpty: false });
  });

  it('asks first while an offer is out, and leaves the link of the client alone', async () => {
    const visitor = await Visitor.withDemo(app);
    const { id, revision } = readPolicySchema.parse(
      (await visitor.post('policies/prepared', {})).body,
    );
    const at = (rest: string) => `policies/${id}/reviews/northgale/${rest}`;
    await visitor.put(`${at('endorsements/spoilage_50k')}?revision=${revision}`).expect(200);
    await visitor.put(at('endorsements/property_deductible_1k')).expect(200);
    const reason = { reason: 'The inventory stands above the floor.' };
    const ready = await visitor.put(at('acceptances/water_backup'), reason).expect(200);
    const sent = await visitor
      .post(`policies/${id}/offer?revision=${(ready.body as { revision: number }).revision}`, {
        carrierId: 'northgale',
        startsOn: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
      })
      .expect(201);
    const asClient = (rest = '', by: object = {}) =>
      request(app.getHttpServer())
        .post(`/api/v1/client-offer${rest}`)
        .set('Authorization', `Bearer ${(sent.body as { token: string }).token}`)
        .send(by);

    const refused = await visitor.startFresh();
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ error: { code: 'OFFER_WOULD_BE_LEFT' } });
    expect(await running(visitor)).toMatchObject({ isEmpty: false });

    const offerBefore = (await asClient().expect(200)).body as { fingerprint: string };
    await visitor.startFresh({ leaveOffer: true }).expect(201);
    await visitor.get(`policies/${id}`).expect(404);
    const signature = {
      name: 'June Park',
      fingerprint: offerBefore.fingerprint,
      acknowledged: ['water_backup'],
      agreed: true,
    };
    const signed = await asClient('/signature', signature).expect(200);
    expect(signed.body).toMatchObject({ state: 'signed' });
  });

  it('says when there is none, without starting one', async () => {
    const visitor = new Visitor(app);
    expect(await running(visitor)).toBeNull();
    expect(await workspaces()).toBe(0);
    await visitor.startFresh().expect(201);
    expect(await running(visitor)).toMatchObject({ isEmpty: true });
  });
});

describe('the end of a demo', () => {
  it('asks for a session on every policy route', async () => {
    const visitor = new Visitor(app);
    const id = '0'.repeat(24);
    const responses = await Promise.all([
      visitor.post('policies', { sampleId: 'juniper-street-bakery' }),
      visitor.get(`policies/${id}`),
      visitor.read(id),
      visitor.patch(`policies/${id}`, {}),
      visitor.get(`policies/${id}/submission`),
      visitor.patch(`policies/${id}/submission`, {}),
      visitor.get(`policies/${id}/quotes`),
      visitor.get(`policies/${id}/reviews/northgale`),
      visitor.get(`policies/${id}/offer`),
      visitor.post(`policies/${id}/offer?revision=0`, {}),
      visitor.post(`policies/${id}/offer/binding?revision=0`, {}),
      visitor.delete(`policies/${id}/offer`),
      ...['endorsements/spoilage_50k', 'acceptances/spoilage', 'supplied/spoilage'].flatMap(
        (path) => [
          visitor.put(`policies/${id}/reviews/northgale/${path}`),
          visitor.delete(`policies/${id}/reviews/northgale/${path}`),
        ],
      ),
    ]);
    for (const { status, body } of responses) {
      expect(status).toBe(401);
      expect(body).toMatchObject({ error: { code: 'SESSION_ENDED' } });
    }
  });

  it('ends on time, even before MongoDB has deleted the data', async () => {
    const visitor = await Visitor.withDemo(app);
    const { id } = await visitor.addSample('juniper-street-bakery');
    await database
      .collection('workspaces')
      .updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1) } });
    const response = await visitor.get(`policies/${id}`);
    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: 'SESSION_ENDED' } });
    // A new demo starts empty.
    await visitor.startDemo().expect(201);
    await visitor.get(`policies/${id}`).expect(404);
  });

  it('has MongoDB delete everything within 24 hours', async () => {
    const visitor = await Visitor.withDemo(app);
    const id = await visitor.confirmSample('juniper-street-bakery');
    await visitor
      .patch(`policies/${id}/submission`, { answers: { contents_value: 1 } })
      .expect(200);
    await visitor.delete(`policies/${id}/reviews/northgale/acceptances/spoilage`).expect(200);
    for (const name of [...collections, 'counters']) {
      const indexes = await database.collection(name).indexes();
      expect(indexes).toContainEqual(
        expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
      );
    }
    const day = 24 * 60 * 60 * 1000;
    for (const name of collections) {
      const { expiresAt } = (await database.collection(name).findOne({})) as unknown as {
        expiresAt: Date;
      };
      expect(expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + day);
      expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + day - 60_000);
    }
  });
});
