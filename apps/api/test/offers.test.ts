import { createHash } from 'node:crypto';

import { Logger } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { carriers, juniperStreetBakery } from '@parity/carriers';
import type { Carrier } from '@parity/carriers';
import {
  clientOfferSchema,
  offerViewSchema,
  readPolicySchema,
  reviewViewSchema,
  sentViewSchema,
  snapshotSchema,
} from '@parity/contracts';
import type { ClientOffer, Offer, Snapshot } from '@parity/contracts';
import { catalogue, explanations } from '@parity/coverage';
import { Types } from 'mongoose';
import type { Connection } from 'mongoose';
import request from 'supertest';
import type { Response, Test } from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { Cases } from '../src/cases/cases.js';
import { OFFER_FORMAT } from '../src/database/models.js';
import { fingerprint } from '../src/offers/snapshot.js';
import { startTestApi, Visitor } from './api.js';
import { TestMongod } from './mongod.js';

const { answers, currentPremiumCents } = juniperStreetBakery;
/** The day after today, by the calendar of UTC, which every place on earth accepts. */
const inDays = (days: number) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const startsOn = inDays(1);
const northgale = { carrierId: 'northgale', startsOn };
const reason = 'Your inventory stands well above the floor, so a backup would damage little.';

let mongod: TestMongod;
let app: NestExpressApplication;
let database: Connection;
let visitor: Visitor;
let policyId: string;

beforeAll(async () => {
  mongod = await TestMongod.create();
  await mongod.start();
  app = await startTestApi(mongod.uri, { WORKSPACES_PER_HOUR: 1000 });
  database = app.get<Connection>(getConnectionToken());
});
afterAll(async () => {
  await app.close();
  await mongod.destroy();
});
/** The bakery with Northgale: two things restored, one left for the client to accept. */
beforeEach(async () => {
  await database.collection('counters').deleteMany({});
  visitor = await Visitor.withDemo(app);
  policyId = await visitor.confirmSample('juniper-street-bakery');
  await visitor.patch(path('/submission'), { answers, currentPremiumCents }).expect(200);
  await resolve();
});

const path = (rest: string) => `policies/${policyId}${rest}`;
const at = (rest: string) => path(`/reviews/northgale${rest}`);

async function resolve() {
  await visitor.put(at('/endorsements/spoilage_50k')).expect(200);
  await visitor.put(at('/endorsements/property_deductible_1k')).expect(200);
  await visitor.put(at('/acceptances/water_backup'), { reason }).expect(200);
}

const revision = async (by = visitor) =>
  offerViewSchema.parse((await by.get(path('/offer')).expect(200)).body).revision;
const post = async (rest: string, body: object = {}, by = visitor) =>
  by.post(path(`/offer${rest}?revision=${await revision(by)}`), body);

async function send(): Promise<string> {
  const response = await post('', northgale);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return sentViewSchema.parse(response.body).token;
}
async function offerNow(by = visitor): Promise<Offer> {
  const { offer } = offerViewSchema.parse((await by.get(path('/offer')).expect(200)).body);
  if (!offer) throw new Error('Expected an offer');
  return offer;
}
/** The client, who has the link and nothing else. */
const client = (token: string, rest = '', body: object = {}, server = app): Test =>
  request(server.getHttpServer())
    .post(`/api/v1/client-offer${rest}`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);
const opened = async (token: string): Promise<ClientOffer> =>
  clientOfferSchema.parse((await client(token).expect(200)).body);
const signatureFor = (offer: ClientOffer, change: object = {}) => ({
  name: 'June Park',
  fingerprint: offer.fingerprint,
  acknowledged: ['water_backup'],
  agreed: true,
  ...change,
});
async function sign(token: string) {
  await client(token, '/signature', signatureFor(await opened(token))).expect(200);
}
const refusal = { items: ['water_backup'], note: 'We had a flood in 2019.' };

function refused(response: Response, code: string, status = 409) {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  expect(response.body).toMatchObject({ error: { code } });
}
const stored = () => database.collection('policies').findOne({ _id: idOf(policyId) });
const idOf = (id: string) => new Types.ObjectId(id);

describe('sending', () => {
  it('stores everything that the client sees, and only a hash of the link', async () => {
    const token = await send();
    expect(token).toMatch(/^[\w-]{43}$/);
    const document = await stored();
    expect(JSON.stringify(document)).not.toContain(token);
    expect(document).toMatchObject({
      offer: { tokenHash: createHash('sha256').update(token).digest('hex') },
    });

    const { snapshot, ...rest } = await opened(token);
    expect(snapshot).toMatchObject({
      policyId,
      policySha256: document?.sha256 as string,
      business: 'Juniper Street Bakery',
      carrier: { id: 'northgale', name: 'Northgale' },
      premiumCents: 2_901_00,
      currentPremiumCents: 3_476_00,
      endorsements: [{ id: 'spoilage_50k' }, { id: 'property_deductible_1k' }],
      startsOn,
    });
    expect(snapshot.breakdown.reduce((sum, { amountCents }) => sum + amountCents, 0)).toBe(
      2_901_00,
    );
    expect(snapshot.items).toHaveLength(18);
    expect(snapshot.items[0]).toMatchObject({
      finding: { itemId: 'water_backup', result: 'lost' },
      acceptedBecause: reason,
    });
    expect(snapshot.answers).toContainEqual(
      expect.objectContaining({ id: 'employees', value: 8, answer: '8' }),
    );
    expect(snapshot.answers).toContainEqual(
      expect.objectContaining({ id: 'business_type', value: 'bakery', answer: 'Bakery' }),
    );
    expect(Math.abs(Date.now() - Date.parse(snapshot.sentAt))).toBeLessThan(60_000);
    expect(rest).toMatchObject({ state: 'opened', signature: null, sentBack: null, bound: null });
    expect(await offerNow()).toMatchObject({ state: 'opened', blocks: ['not_signed'] });
  });

  it('says who gave each value', async () => {
    const { items } = readPolicySchema.parse((await visitor.get(path(''))).body);
    const read = items.medical_expenses.value;
    const value = { status: 'stated', value: 6_000_00 };
    await visitor.patch(path(''), { itemId: 'medical_expenses', read, value }).expect(200);
    await visitor
      .put(path('/reviews/ferrowick/supplied/hired_non_owned_auto'), {
        status: 'stated',
        value: 1_000_000_00,
      })
      .expect(200);
    const review = reviewViewSchema.parse((await visitor.get(path('/reviews/ferrowick'))).body);
    for (const block of review.result.status === 'quoted' ? review.result.blocks : []) {
      if (!('itemId' in block)) throw new Error('Expected an item');
      await visitor
        .put(path(`/reviews/ferrowick/acceptances/${block.itemId}`), { reason })
        .expect(200);
    }
    const response = await post('', { carrierId: 'ferrowick', startsOn });
    const { snapshot } = sentViewSchema.parse(response.body).offer ?? {};
    const item = (id: string) => snapshot?.items.find(({ finding }) => finding.itemId === id);
    expect(item('medical_expenses')).toMatchObject({ currentFrom: 'agent', quoteFrom: 'carrier' });
    expect(item('hired_non_owned_auto')).toMatchObject({
      currentFrom: 'policy',
      quoteFrom: 'agent',
    });
  });

  it('never says that the agent gave a value that the demo filled in', async () => {
    const other = await Visitor.withDemo(app);
    const { id } = readPolicySchema.parse((await other.post('policies/prepared', {})).body);
    policyId = id;
    visitor = other;
    await other.get(path('')).expect(200);
    await resolve();
    const { snapshot } = await opened(await send());
    expect(new Set(snapshot.items.map(({ currentFrom }) => currentFrom))).toEqual(
      new Set(['policy']),
    );
  });

  it('takes a start from today up to 90 days ahead, wherever the agent is', async () => {
    // Half an hour before noon in UTC it is still yesterday in some places, and tomorrow in others.
    const now = new Date(`${inDays(0)}T11:30:00Z`);
    vi.useFakeTimers({ now, toFake: ['Date'] });
    try {
      const seen = await revision();
      const start = (day: unknown) =>
        visitor.post(path(`/offer?revision=${seen}`), { carrierId: 'northgale', startsOn: day });
      for (const day of [inDays(-2), inDays(92), inDays(400)]) {
        refused(await start(day), 'START_NOT_POSSIBLE', 400);
      }
      for (const day of [undefined, null, '', '2027-02-30', '2027-3-11', '2027-03-11T00:00:00Z']) {
        refused(await start(day), 'BAD_REQUEST', 400);
      }
      for (const day of [inDays(-1), inDays(1), inDays(91)]) {
        const response = await post('', { carrierId: 'northgale', startsOn: day });
        expect(sentViewSchema.parse(response.body).offer?.snapshot.startsOn).toBe(day);
        await visitor.delete(path('/offer')).expect(200);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('is refused while something is open, without a quote or with an old page', async () => {
    refused(await post('', { carrierId: 'ferrowick', startsOn }), 'NOT_READY');
    const old = (await revision()) - 1;
    refused(await visitor.post(path(`/offer?revision=${old}`), northgale), 'CASE_CHANGED');
    await visitor.delete(at('/acceptances/water_backup')).expect(200);
    refused(await post('', northgale), 'NOT_READY');
    await visitor.patch(path('/submission'), { answers: { sells_alcohol: true } }).expect(200);
    refused(await post('', northgale), 'NOT_READY');
    expect((await post('', { carrierId: 'nobody', startsOn })).status).toBe(404);
    expect(await stored()).not.toHaveProperty('offer');
  });

  it('gives one link when several requests arrive together', async () => {
    const seen = await revision();
    const replies = await Promise.all(
      Array.from({ length: 5 }, () => visitor.post(path(`/offer?revision=${seen}`), northgale)),
    );
    expect(replies.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([
      201, 409, 409, 409, 409,
    ]);
  });
});

/** Every way to change a case. */
const changes: [string, () => Test][] = [
  [
    'a policy value',
    () =>
      visitor.patch(path(''), {
        itemId: 'water_backup',
        read: { status: 'stated', value: 25_000_00 },
        value: { status: 'not_included' },
      }),
  ],
  ['an answer', () => visitor.patch(path('/submission'), { answers: { employees: 80 } })],
  [
    'what the client pays now',
    () => visitor.patch(path('/submission'), { currentPremiumCents: 1 }),
  ],
  ...['northgale', 'ferrowick'].flatMap((carrierId): [string, () => Test][] => {
    const on = (rest: string) => path(`/reviews/${carrierId}${rest}`);
    const value = { status: 'stated', value: 1_000_000_00 };
    return [
      [`an endorsement of ${carrierId}`, () => visitor.put(on('/endorsements/x'))],
      [`no endorsement of ${carrierId}`, () => visitor.delete(on('/endorsements/x'))],
      [
        `an acceptance for ${carrierId}`,
        () => visitor.put(on('/acceptances/water_backup'), { reason: 'Another reason.' }),
      ],
      [
        `a withdrawn acceptance for ${carrierId}`,
        () => visitor.delete(on('/acceptances/water_backup')),
      ],
      [
        `a supplied value for ${carrierId}`,
        () => visitor.put(on('/supplied/hired_non_owned_auto'), value),
      ],
      [
        `no supplied value for ${carrierId}`,
        () => visitor.delete(on('/supplied/hired_non_owned_auto')),
      ],
    ];
  }),
];

describe('the lock', () => {
  it('refuses every change until the offer is taken back, and for good once it is bound', async () => {
    const token = await send();
    const refuseAll = async (code: string) => {
      const before = await stored();
      for (const [name, change] of changes) {
        const response = await change();
        expect(response.body, name).toMatchObject({ error: { code } });
        expect(response.status).toBe(409);
      }
      refused(await post('', northgale), code);
      expect(await stored()).toEqual(before);
    };
    await refuseAll('OFFER_IS_OUT');
    await opened(token);
    await refuseAll('OFFER_IS_OUT');
    await sign(token);
    await refuseAll('OFFER_IS_OUT');
    expect((await post('/binding')).status).toBe(200);
    await refuseAll('ALREADY_BOUND');
    refused(await visitor.delete(path('/offer')), 'ALREADY_BOUND');
    expect(await offerNow()).toMatchObject({ state: 'bound' });
  });

  it('also holds after the client sent it back', async () => {
    const token = await send();
    await client(token, '/refusal', refusal).expect(200);
    for (const [, change] of changes) refused(await change(), 'OFFER_IS_OUT');
  });

  it('shows on every page about the case', async () => {
    await send();
    const sent = { carrierId: 'northgale', state: 'sent' };
    for (const page of ['', '/submission', '/quotes', '/reviews/ferrowick', '/offer']) {
      expect((await visitor.get(path(page))).body, page).toMatchObject({ sent });
    }
  });
});

describe('the first day of the new policy', () => {
  const clock = (time: string) => {
    vi.useFakeTimers({ now: new Date(time), toFake: ['Date'] });
  };
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is signed for, and binds until that day is over everywhere on earth', async () => {
    const day = inDays(0);
    const response = await post('', { carrierId: 'northgale', startsOn: day });
    const { token } = sentViewSchema.parse(response.body);
    const offer = await opened(token);
    expect(offer.snapshot.startsOn).toBe(day);
    expect(fingerprint({ ...offer.snapshot, startsOn: inDays(1) })).not.toBe(offer.fingerprint);
    await sign(token);
    await database
      .collection('policies')
      .updateOne({ _id: idOf(policyId) }, { $set: { expiresAt: new Date(Date.now() + 1e9) } });
    await database
      .collection('workspaces')
      .updateMany({}, { $set: { expiresAt: new Date(Date.now() + 1e9) } });

    // It ends last at UTC-12, which is noon of the next day in UTC.
    clock(`${inDays(1)}T12:00:01Z`);
    expect((await offerNow()).blocks).toEqual(['start_passed']);
    const late = await post('/binding');
    refused(late, 'START_PASSED');
    expect(late.text).toContain('Take the offer back');
    expect((await stored())?.offer).not.toHaveProperty('bound');

    vi.useRealTimers();
    clock(`${inDays(1)}T11:59:00Z`);
    expect((await offerNow()).blocks).toEqual([]);
    expect((await post('/binding')).status).toBe(200);
  });

  it('leaves taking back as the way out', async () => {
    const token = await send();
    await sign(token);
    await database
      .collection('policies')
      .updateOne({ _id: idOf(policyId) }, { $set: { 'offer.snapshot.startsOn': inDays(-3) } });
    expect((await offerNow()).blocks).toContain('start_passed');
    await visitor.delete(path('/offer')).expect(200);
    await opened(await send());
  });
});

describe('taking back', () => {
  it('ends the link and the signature, and unlocks the case', async () => {
    const token = await send();
    await sign(token);
    await revision(); // what the agent's page shows
    const response = await visitor.delete(path('/offer')).expect(200);
    expect(response.body).toMatchObject({ offer: null, sent: null });
    refused(await client(token), 'LINK_NOT_VALID', 404);
    expect(await stored()).not.toHaveProperty('offer');
    // A lost reply: the same again does no harm.
    await visitor.delete(path('/offer')).expect(200);
    await visitor.patch(path('/submission'), { currentPremiumCents: 1 }).expect(200);

    // The old link does not reach the next offer either.
    const next = await send();
    expect(next).not.toBe(token);
    refused(await client(token), 'LINK_NOT_VALID', 404);
    expect(await opened(next)).toMatchObject({ signature: null });
  });

  it('does not throw away a signature that the agent has not seen', async () => {
    const token = await send();
    const seen = await revision();
    await sign(token);
    refused(await visitor.delete(path(`/offer?revision=${seen}`)), 'CASE_CHANGED');
    expect(await offerNow()).toMatchObject({ state: 'signed' });
  });

  it('is still possible when the client only opened it', async () => {
    const token = await send();
    const seen = await revision();
    await opened(token);
    await visitor.delete(path(`/offer?revision=${seen}`)).expect(200);
  });

  it('never leaves half of it when the client signs at the same moment', async () => {
    const outcomes = new Set<string>();
    for (let round = 0; round < 12; round++) {
      const token = await send();
      const signature = signatureFor(await opened(token));
      const seen = await revision();
      const takeBack = () => visitor.delete(path(`/offer?revision=${seen}`));
      const signing = () => client(token, '/signature', signature);
      const [back, signed] = await Promise.all(
        round % 2 ? [takeBack(), signing()] : [signing(), takeBack()].toReversed(),
      );
      const { offer } = offerViewSchema.parse((await visitor.get(path('/offer'))).body);
      if (back?.status === 200) {
        expect(offer).toBeNull();
        expect(signed?.status).toBe(404);
        outcomes.add('taken back');
      } else {
        expect([back?.status, signed?.status, offer?.state]).toEqual([409, 200, 'signed']);
        outcomes.add('signed');
        await visitor.delete(path('/offer')).expect(200);
      }
    }
    expect(outcomes.size).toBeGreaterThan(0);
  });
});

describe('the link', () => {
  it('gives one plain answer whatever is wrong with it', async () => {
    const token = await send();
    const wrong = [
      '',
      'x',
      'x'.repeat(43),
      token.slice(0, -1),
      `${token}a`,
      createHash('sha256').update(token).digest('hex'), // what the database holds
    ];
    const replies = await Promise.all(wrong.map((each) => client(each)));
    replies.push(await request(app.getHttpServer()).post('/api/v1/client-offer').send({}));
    const signing = signatureFor(await opened(token));
    replies.push(await client('x', '/signature', signing), await client('x', '/refusal', refusal));
    await database
      .collection('policies')
      .updateOne({ _id: idOf(policyId) }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    replies.push(
      await client(token),
      await client(token, '/signature', signing),
      await client(token, '/refusal', refusal),
    );
    const bodies = replies.map(({ status, body }) => {
      const { error } = body as { error: { code: string; message: string } };
      return JSON.stringify([status, error.code, error.message]);
    });
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0]).toContain('LINK_NOT_VALID');
  });

  it('belongs to one case, which the database itself makes sure of', async () => {
    await send();
    const another = new Types.ObjectId();
    const { _id, ...copy } = (await stored()) ?? {};
    const insert = database
      .collection('policies')
      .insertOne({ ...copy, _id: another, sha256: 'another' });
    await expect(insert).rejects.toThrow(/E11000.*offer\.tokenHash/);
  });

  it('limits wrong tries, and still opens for the right client', async () => {
    const token = await send();
    await client('x').expect(404);
    await database.collection('counters').updateMany({}, { $set: { count: 300 } });
    refused(await client('x'), 'TOO_MANY_TRIES', 429);
    await opened(token);
    await opened(token); // the first time is another path in the code
  });

  it('opens nothing that belongs to the agent', async () => {
    const token = await send();
    const cookies = [`__Host-session=${token}`, `session=${token}`];
    for (const page of ['', '/submission', '/quotes', '/reviews/northgale', '/offer']) {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/${path(page)}`)
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', cookies);
      refused(response, 'SESSION_ENDED', 401);
    }
    for (const [method, rest] of [
      ['post', ''],
      ['post', '/binding'],
      ['delete', ''],
    ] as const) {
      const anyone = request(app.getHttpServer());
      const response = await anyone[method](`/api/v1/${path(`/offer${rest}`)}?revision=0`)
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', cookies)
        .send(northgale);
      refused(response, 'SESSION_ENDED', 401);
    }
  });

  it('is needed to sign: the session of the agent is not enough', async () => {
    const token = await send();
    const offer = await opened(token);
    refused(await visitor.post('client-offer', {}), 'LINK_NOT_VALID', 404);
    refused(
      await visitor.post('client-offer/signature', signatureFor(offer)),
      'LINK_NOT_VALID',
      404,
    );
    refused(await visitor.post('client-offer/refusal', refusal), 'LINK_NOT_VALID', 404);
    // Nor does the agent get the link again from anywhere.
    const pages = await Promise.all(
      ['', '/submission', '/quotes', '/reviews/northgale', '/offer'].map((page) =>
        visitor.get(path(page)),
      ),
    );
    for (const { text } of pages) {
      expect(text).not.toContain(token);
      expect(text).not.toContain('tokenHash');
    }
  });

  it('keeps the offer of another demo out of reach', async () => {
    await send();
    const other = await Visitor.withDemo(app);
    await other.get(path('/offer')).expect(404);
    await other.delete(path('/offer?revision=0')).expect(404);
    await other.post(path('/offer/binding?revision=0'), {}).expect(404);
  });

  it('tells the client nothing about the work of the agent', async () => {
    const view = await opened(await send());
    expect(Object.keys(view).toSorted()).toEqual(
      [
        'bound',
        'expiresAt',
        'fingerprint',
        'sentBack',
        'signature',
        'snapshot',
        'state',
      ].toSorted(),
    );
  });

  it('never reaches a log, not even when the request fails', async () => {
    const written: string[] = [];
    const spies = [process.stdout, process.stderr].map((stream) =>
      vi.spyOn(stream, 'write').mockImplementation((text) => {
        written.push(String(text));
        return true;
      }),
    );
    try {
      const token = await send();
      await sign(token);
      await client(token, '/signature', { name: 1 }).expect(400);
      const policies = database.model('Policy');
      const broken = vi.spyOn(policies, 'findOneAndUpdate').mockImplementation(() => {
        throw new Error('The database is broken');
      });
      await client(token).expect(500);
      broken.mockRestore();
      const log = written.join('');
      expect(log).toContain('The database is broken');
      expect(log).not.toContain(token);
      expect(log).not.toContain(createHash('sha256').update(token).digest('hex'));
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe('signing', () => {
  it('needs the fingerprint of what was shown and every item, and no other', async () => {
    const token = await send();
    const offer = await opened(token);
    const attempt = (change: object) => client(token, '/signature', signatureFor(offer, change));
    refused(await attempt({ fingerprint: 'a'.repeat(64) }), 'OTHER_OFFER');
    refused(await attempt({ acknowledged: [] }), 'NOT_ACKNOWLEDGED');
    refused(await attempt({ acknowledged: ['spoilage'] }), 'NOT_ACKNOWLEDGED');
    refused(await attempt({ acknowledged: ['water_backup', 'cyber'] }), 'NOT_ACKNOWLEDGED');
    for (const change of [{ name: '\u200B' }, { name: ' ' }, { agreed: false }]) {
      refused(await attempt(change), 'BAD_REQUEST', 400);
    }
    expect(await offerNow()).toMatchObject({ signature: null });
    refused(await post('/binding'), 'NOT_SIGNED');
  });

  it('can be repeated, but not done differently', async () => {
    const token = await send();
    const offer = await opened(token);
    const [first, second] = await Promise.all([
      client(token, '/signature', signatureFor(offer)),
      client(token, '/signature', signatureFor(offer)),
    ]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.body).toEqual(second.body);
    const { signature } = clientOfferSchema.parse(first.body);
    expect(signature).toMatchObject({
      name: 'June Park',
      acknowledged: ['water_backup'],
      fingerprint: offer.fingerprint,
    });
    refused(
      await client(token, '/signature', signatureFor(offer, { name: 'Someone Else' })),
      'ALREADY_SIGNED',
    );
    refused(await client(token, '/refusal', refusal), 'ALREADY_SIGNED');
    expect((await opened(token)).signature).toEqual(signature);
  });
});

describe('sending back', () => {
  it('tells the agent what to keep, also after taking the offer back', async () => {
    const token = await send();
    for (const bad of [
      { items: [], note: null },
      { items: ['spoilage'], note: null }, // nothing that was asked for
    ]) {
      expect((await client(token, '/refusal', bad)).status).toBe(400);
    }
    await client(token, '/refusal', refusal).expect(200);
    await client(token, '/refusal', refusal).expect(200);
    refused(await client(token, '/refusal', { ...refusal, note: null }), 'ALREADY_SENT_BACK');
    refused(
      await client(token, '/signature', signatureFor(await opened(token))),
      'ALREADY_SENT_BACK',
    );
    expect(await offerNow()).toMatchObject({ state: 'sent_back', sentBack: refusal });
    refused(await post('/binding'), 'NOT_SIGNED');

    await visitor.delete(path('/offer')).expect(200);
    const returned = async (carrierId: string) =>
      reviewViewSchema.parse((await visitor.get(path(`/reviews/${carrierId}`))).body).returned;
    // On every quote, because the agent may go on with another one.
    for (const carrierId of ['northgale', 'ferrowick']) {
      expect(await returned(carrierId)).toEqual({ ...refusal, carrier: 'Northgale' });
    }
    // Nothing is to be answered while an offer is out.
    expect((await post('', { carrierId: 'brindlemoor', startsOn })).status).toBe(201);
    expect(await returned('northgale')).toBeNull();
    expect(await returned('brindlemoor')).toBeNull();
  });
});

describe('after a refusal', () => {
  /** The client sends it back, and the agent takes it back. */
  async function refuse(token: string, body: object = refusal) {
    await client(token, '/refusal', body).expect(200);
    await revision();
    await visitor.delete(path('/offer')).expect(200);
  }
  const change = (text: string) =>
    visitor.put(at('/acceptances/water_backup'), { reason: text }).expect(200);
  const again = (message?: string) => post('', { ...northgale, message });

  it('does not send the same offer again', async () => {
    await refuse(await send());
    const response = await again();
    refused(response, 'UNCHANGED_SINCE_REFUSAL');
    expect(response.text).toContain('write them an answer');
    expect(await stored()).not.toHaveProperty('offer');

    // Nor after another offer was out in between.
    await change('The floor was raised last year.');
    expect((await again()).status).toBe(201);
    await visitor.delete(path('/offer')).expect(200);
    await change(reason);
    refused(await again(), 'UNCHANGED_SINCE_REFUSAL');
  });

  it('can go on with another reason or an answer to the client, but not the same one twice', async () => {
    await refuse(await send());
    const token = sentViewSchema.parse((await again('As you said on the phone.')).body).token;
    expect((await opened(token)).snapshot.message).toBe('As you said on the phone.');
    await refuse(token);
    refused(await again('As you said on the phone.'), 'UNCHANGED_SINCE_REFUSAL');
    refused(await again(), 'UNCHANGED_SINCE_REFUSAL');
    await change('You told me that you can carry this risk yourself.');
    expect((await again()).status).toBe(201);
  });

  it('is the same offer without the message that went with it', async () => {
    const sent = await again('A first message.');
    await refuse(sentViewSchema.parse(sent.body).token);
    refused(await again(), 'UNCHANGED_SINCE_REFUSAL');
    expect((await again('Another message.')).status).toBe(201);
  });

  it('is another offer with another first day', async () => {
    await refuse(await send());
    refused(await again(), 'UNCHANGED_SINCE_REFUSAL');
    expect((await post('', { ...northgale, startsOn: inDays(5) })).status).toBe(201);
  });

  it('remembers every refusal, and speaks of the newest one', async () => {
    await refuse(await send());
    await change('You told me that you can carry this risk yourself.');
    await refuse(await send(), { items: [], note: 'Too expensive.' });

    const { returned } = reviewViewSchema.parse((await visitor.get(at(''))).body);
    expect(returned).toEqual({ carrier: 'Northgale', items: [], note: 'Too expensive.' });
    // The older one still counts.
    await change(reason);
    refused(await again(), 'UNCHANGED_SINCE_REFUSAL');
    await change('The floor was raised last year.');
    const { snapshot } = await opened(await send());
    expect(snapshot.previous).toMatchObject({ note: 'Too expensive.', items: [] });
  });

  it('tells the client what they sent back, and how it stands now', async () => {
    const first = await send();
    expect((await opened(first)).snapshot.previous).toBeNull();
    await refuse(first);
    await change('You told me that you can carry this risk yourself.');
    const next = await opened(await send());
    expect(next.snapshot.previous).toMatchObject({
      carrierName: 'Northgale',
      note: refusal.note,
      items: [
        {
          itemId: 'water_backup',
          label: 'Water backup',
          was: 'Not covered',
          now: 'Not covered, and you are asked about it again',
        },
      ],
    });

    // Brindlemoor covers it, so the same item is settled there.
    await visitor.delete(path('/offer')).expect(200);
    const other = sentViewSchema.parse(
      (await post('', { carrierId: 'brindlemoor', startsOn })).body,
    );
    expect(other.offer?.snapshot.previous?.items).toMatchObject([
      { was: 'Not covered', now: '$25,000, the same as today' },
    ]);
  });
});

describe('an offer that another release stored in another format', () => {
  /** As the first release stored it, and as a later one could. */
  const others: [string, object][] = [
    ['an older one', { $unset: { 'offer.format': 1, 'offer.snapshot.items.$[].words': 1 } }],
    ['a newer one', { $set: { 'offer.format': 99, 'offer.snapshot': { pages: [] } } }],
  ];
  const change = async (update: object) => {
    await database.collection('policies').updateOne({ _id: idOf(policyId) }, update);
  };

  it.each(others)('cannot be read, signed or bound: %s', async (_, other) => {
    const token = await send();
    const offer = await opened(token);
    await change(other);
    refused(await client(token), 'LINK_NOT_VALID', 404);
    refused(await client(token, '/signature', signatureFor(offer)), 'LINK_NOT_VALID', 404);
    refused(await client(token, '/refusal', refusal), 'LINK_NOT_VALID', 404);
    expect(await stored()).not.toHaveProperty('offer.signature');

    const sent = { carrierId: null, state: 'opened' };
    const response = await visitor.get(path('/offer')).expect(200);
    expect(response.body).toMatchObject({ offer: null, sent });
    for (const page of ['', '/submission', '/quotes', '/reviews/northgale']) {
      expect((await visitor.get(path(page)).expect(200)).body).toMatchObject({ sent });
    }
    refused(await post('/binding'), 'OFFER_OUTDATED');
  });

  it.each(others)('can be taken back, whatever the client answered: %s', async (_, other) => {
    const clientAnswers = [
      () => Promise.resolve(),
      (token: string) => client(token, '/refusal', refusal).expect(200),
      sign,
    ];
    for (const answer of clientAnswers) {
      await answer(await send());
      await change(other);
      await revision();
      await visitor.delete(path('/offer')).expect(200);
      expect(await stored()).not.toHaveProperty('offer');
    }
    await opened(await send());
  });

  it.each(others)('stays bound: %s', async (_, other) => {
    const token = await send();
    await sign(token);
    expect((await post('/binding')).status).toBe(200);
    await change(other);
    refused(await client(token), 'LINK_NOT_VALID', 404);
    const response = await visitor.get(path('/offer')).expect(200);
    expect(response.body).toMatchObject({ offer: null, sent: { state: 'bound' } });
    await revision();
    refused(await visitor.delete(path('/offer')), 'ALREADY_BOUND');
  });

  it('has another number whenever the shape of a snapshot changes', () => {
    const shape = createHash('sha256').update(JSON.stringify(z.toJSONSchema(snapshotSchema)));
    // If this fails, raise `OFFER_FORMAT`, and put both new values here.
    expect([OFFER_FORMAT, shape.digest('hex').slice(0, 12)]).toEqual([2, 'bdb3fc5d266d']);
  });
});

describe('what the client reads', () => {
  it('asks to accept items only when there are some, and always confirms the answers', async () => {
    const { snapshot } = await opened(await send());
    expect(snapshot.statement).toMatch(/accept/);
    expect(snapshot.statement).toContain(
      `the ${snapshot.answers.length} answers about my business are correct`,
    );
    await visitor.delete(path('/offer')).expect(200);
    const other = sentViewSchema.parse(
      (await post('', { carrierId: 'brindlemoor', startsOn })).body,
    );
    expect(other.offer?.snapshot.statement).not.toMatch(/accept|check/);
    expect(other.offer?.snapshot.statement).toContain('answers about my business are correct');
  });

  it('is stored in words, for each item and each answer', async () => {
    const { snapshot } = await opened(await send());
    expect(snapshot.items[0]?.words).toEqual({
      label: 'Water backup',
      explanation: 'Pays for damage when a drain or sewer backs up into the premises.',
      result: 'Lost',
      today: '$25,000',
      offered: 'Not covered',
      accepting: null,
    });
    const answer = (id: string) => snapshot.answers.find((each) => each.id === id);
    expect(answer('employees')).toMatchObject({ value: 8, answer: '8' });
    expect(answer('annual_sales')).toMatchObject({ value: 620_000_00, answer: '$620,000' });
    expect(answer('sells_alcohol')).toMatchObject({ value: false, answer: 'No' });
    expect(answer('business_type')).toMatchObject({ value: 'bakery', answer: 'Bakery' });
  });

  it('speaks to them about their business, not to the agent', async () => {
    const { snapshot } = await opened(await send());
    const texts = snapshot.answers.map(({ text }) => text);
    expect(texts).toContain('How many full years have you been in business?');
    expect(texts.filter((text) => /\b(client|the business)\b/i.test(text))).toEqual([]);
  });

  it('says what accepting means when nobody knows the value of today', async () => {
    const { items } = readPolicySchema.parse((await visitor.get(path(''))).body);
    const read = items.business_income_waiting_period.value;
    const value = { status: 'unknown' };
    await visitor
      .patch(path(''), { itemId: 'business_income_waiting_period', read, value })
      .expect(200);
    await visitor.put(at('/acceptances/business_income_waiting_period'), { reason }).expect(200);
    const { snapshot } = await opened(await send());
    const item = snapshot.items.find(
      ({ finding }) => finding.itemId === 'business_income_waiting_period',
    );
    expect(item?.words).toMatchObject({
      today: 'The current policy does not say',
      accepting:
        'Accepting means that you take 72 hours without knowing whether that is worse than what you have today.',
    });
  });
});

describe('binding', () => {
  it('binds what was signed, and returns the same number again', async () => {
    const token = await send();
    refused(await post('/binding'), 'NOT_SIGNED');
    await sign(token);
    const seen = await revision();
    const bind = () => visitor.post(path(`/offer/binding?revision=${seen}`), {});
    // All of them read the signed offer before the first one binds it.
    const cases = app.get(Cases);
    const find = cases.find.bind(cases);
    const everyoneHasRead = Promise.withResolvers<undefined>();
    let reads = 0;
    const spy = vi.spyOn(cases, 'find').mockImplementation(async (...which) => {
      const policy = await find(...which);
      if (++reads === 20) everyoneHasRead.resolve(undefined);
      await everyoneHasRead.promise;
      return policy;
    });
    const replies = await Promise.all(Array.from({ length: 20 }, bind));
    spy.mockRestore();
    replies.push(await bind());
    const numbers = replies.map(({ status, body }) => {
      expect(status).toBe(200);
      return offerViewSchema.parse(body).offer?.bound?.policyNumber;
    });
    expect(new Set(numbers).size).toBe(1);
    expect(numbers[0]).toMatch(/^DEMO-\d{8}$/);
    expect(await revision()).toBe(seen + 1);
    // The client sees it too, and nothing else has changed for them.
    expect(await opened(token)).toMatchObject({
      state: 'bound',
      bound: { policyNumber: numbers[0] },
      snapshot: { premiumCents: 2_901_00 },
    });
  });

  it('needs the page to show the signature', async () => {
    const token = await send();
    const seen = await revision();
    await sign(token);
    refused(await visitor.post(path(`/offer/binding?revision=${seen}`), {}), 'CASE_CHANGED');
    await revision();
    await visitor.delete(path('/offer')).expect(200);
    refused(await post('/binding'), 'CASE_CHANGED');
  });

  /** The same data at a server that was released with other carriers. */
  async function release(
    change: Partial<Carrier>,
    run: (next: NestExpressApplication) => Promise<void>,
  ) {
    const changed = carriers.map((each) =>
      each.id === 'northgale' ? { ...each, ...change } : each,
    );
    const next = await startTestApi(mongod.uri, {}, [], changed);
    try {
      await run(next);
    } finally {
      await next.close();
    }
  }
  const released = carriers.find(({ id }) => id === 'northgale');
  if (!released) throw new Error('Expected Northgale');
  const { rating, endorsements } = released;

  it.each<[string, Partial<Carrier>]>([
    ['a rate', { rating: { ...rating, baseCents: rating.baseCents + 10_00 } }],
    [
      'only a label',
      { endorsements: endorsements.map((each) => ({ ...each, label: `${each.label}.` })) },
    ],
    ['the name of the carrier', { name: 'Northgale Mutual' }],
    ['the carrier so that it fails', { declines: [null as never] }],
  ])('stops when a release changed %s after the signature', async (_, change) => {
    const token = await send();
    await sign(token);
    await release(change, async (next) => {
      const there = visitor.on(next);
      expect(await offerNow(there)).toMatchObject({ state: 'signed', blocks: ['quote_changed'] });
      refused(await post('/binding', {}, there), 'QUOTE_CHANGED');
      // The client still sees what they signed.
      const response = await client(token, '', {}, next).expect(200);
      expect(response.body).toMatchObject({ snapshot: { premiumCents: 2_901_00 } });
    });
    // Nothing was lost: with the old rates it can be bound.
    expect((await post('/binding')).status).toBe(200);
  });

  /** Words that a release could change without changing any value. */
  it.each<[string, object, string]>([
    ['the explanation of an item', explanations, 'water_backup'],
    ['the name of an item', catalogue.water_backup, 'label'],
    ['the name of a value', catalogue.valuation.worstToBest[1], 'label'],
  ])('stops when a release changed %s', async (_, words, key) => {
    const token = await send();
    await sign(token);
    const signed = await opened(token);
    const before = Reflect.get(words, key) as string;
    Reflect.set(words, key, `${before}, in other words`);
    try {
      refused(await post('/binding'), 'QUOTE_CHANGED');
      expect(await opened(token)).toEqual(signed);
      expect(JSON.stringify(signed.snapshot)).toContain(before);
    } finally {
      Reflect.set(words, key, before);
    }
    expect((await post('/binding')).status).toBe(200);
  });

  it('does not blame the quote when the case itself cannot be read', async () => {
    const token = await send();
    await sign(token);
    await database
      .collection('policies')
      .updateOne({ _id: idOf(policyId) }, { $unset: { 'confirmed.water_backup': 1 } });
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    refused(await post('/binding'), 'QUOTE_CHANGED');
    expect(error).toHaveBeenCalled();
    expect(error.mock.calls.join()).not.toContain('Quoting');
    error.mockRestore();
  });

  it.each<[string, object]>([
    ['an answer, such as 80 employees', { 'answers.employees': 80 }],
    ['a policy value', { 'confirmed.medical_expenses.value.value': 6_000_00 }],
    ['who gave a value', { 'confirmed.medical_expenses.how': 'corrected' }],
    ['a reason', { 'reviews.northgale.accepted.water_backup.reason': 'Because I say so.' }],
    ['what the client pays now', { currentPremiumCents: 9_000_00 }],
    ['an endorsement', { 'reviews.northgale.endorsements': ['spoilage_50k'] }],
    ['the business', { title: 'Another Bakery' }],
    ['the explanation that was shown', { 'offer.snapshot.items.0.words.explanation': 'Nothing.' }],
    ['the sentence that was agreed to', { 'offer.snapshot.statement': 'I agree.' }],
    ['what was said about the last offer', { 'offer.snapshot.message': 'Sign here.' }],
    ['the first day that was shown', { 'offer.snapshot.startsOn': inDays(5) }],
    ['the price that was shown', { 'offer.snapshot.premiumCents': 1_00 }],
    ['what the client checked', { 'offer.signature.acknowledged': [] }],
    ['the name', { 'offer.signature.name': '' }],
    ['what the signature is for', { 'offer.signature.fingerprint': 'a'.repeat(64) }],
  ])('stops when the database has another version of %s', async (_, $set) => {
    const token = await send();
    await sign(token);
    await database.collection('policies').updateOne({ _id: idOf(policyId) }, { $set });
    const response = await post('/binding');
    expect(response.status).toBe(409);
    expect(await offerNow()).toMatchObject({ bound: null });
  });
});

describe('the sentence that the client agrees to', () => {
  it('is worked out again when binding, even if the signature fits the stored one', async () => {
    await sign(await send());
    const policies = database.collection<{ offer: { snapshot: Snapshot } }>('policies');
    const { offer } = (await policies.findOne({ _id: idOf(policyId) })) ?? {};
    if (!offer) throw new Error('Expected an offer');
    const snapshot = { ...offer.snapshot, statement: 'I agree to anything.' };
    const $set = {
      'offer.snapshot': snapshot,
      'offer.signature.fingerprint': fingerprint(snapshot),
    };
    await database.collection('policies').updateOne({ _id: idOf(policyId) }, { $set });
    refused(await post('/binding'), 'QUOTE_CHANGED');
  });
});

describe('the fingerprint', () => {
  let snapshot: Snapshot;
  beforeEach(async () => {
    ({ snapshot } = await opened(await send()));
  });

  it('is the same in any order of keys', () => {
    const backwards = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(backwards);
      if (value === null || typeof value !== 'object') return value;
      return Object.fromEntries(
        Object.entries(value)
          .toReversed()
          .map(([key, each]) => [key, backwards(each)]),
      );
    };
    const reordered = backwards(snapshot) as Snapshot;
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(snapshot));
    expect(fingerprint(reordered)).toBe(fingerprint(snapshot));
  });

  it('changes with every single value in the snapshot', () => {
    const seen = new Set([fingerprint(snapshot)]);
    let count = 1;
    /** Changes one value after the other, and puts it back. */
    const visit = (parent: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(parent)) {
        if (value !== null && typeof value === 'object') {
          visit(value as typeof parent);
          continue;
        }
        // Another type with the same text, such as "5" for 5, must not look the same.
        for (const other of [typeof value === 'string' ? `${value}.` : String(value), undefined]) {
          parent[key] = other;
          seen.add(fingerprint(snapshot));
          count++;
        }
        parent[key] = value;
      }
    };
    visit(snapshot);
    expect(count).toBeGreaterThan(200);
    expect(seen.size).toBe(count);
  });
});
