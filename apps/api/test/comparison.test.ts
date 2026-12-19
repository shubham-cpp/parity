import { getConnectionToken } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { carriers, juniperStreetBakery, type Carrier } from '@parity/carriers';
import {
  quotesViewSchema,
  reviewViewSchema,
  submissionViewSchema,
  type QuotesView,
  type SaveSubmission,
} from '@parity/contracts';
import { itemIds, type ItemId, type Policy } from '@parity/coverage';
import type { Connection } from 'mongoose';
import type { Test } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env.js';
import { startTestApi, Visitor } from './api.js';
import { TestMongod } from './mongod.js';

const BAKERY = 'juniper-street-bakery';
const { answers, currentPremiumCents } = juniperStreetBakery;
const bakeryAnswers = { answers, currentPremiumCents } as SaveSubmission;

let mongod: TestMongod;
let app: NestExpressApplication;
let database: Connection;
let visitor: Visitor;
let policyId: string;

const limits: Partial<Env> = { WORKSPACES_PER_HOUR: 1000 };

beforeAll(async () => {
  mongod = await TestMongod.create();
  await mongod.start();
  app = await startTestApi(mongod.uri, limits);
  database = app.get<Connection>(getConnectionToken());
});
afterAll(async () => {
  await app.close();
  await mongod.destroy();
});
beforeEach(async () => {
  visitor = await Visitor.withDemo(app);
  policyId = await visitor.confirmSample(BAKERY);
});

const save = async (changes: SaveSubmission, by = visitor) =>
  submissionViewSchema.parse(
    (await by.patch(`policies/${policyId}/submission`, changes).expect(200)).body,
  );
const quotes = async (by = visitor): Promise<QuotesView['quotes']> =>
  quotesViewSchema.parse((await by.get(`policies/${policyId}/quotes`).expect(200)).body).quotes;
const at = (carrierId: string, rest = '') => `policies/${policyId}/reviews/${carrierId}${rest}`;
const review = async (carrierId: string, by = visitor) =>
  quoted((await by.get(at(carrierId)).expect(200)).body);

/** The result of a review that has a price. */
function quoted(body: unknown) {
  const { result } = reviewViewSchema.parse(body);
  if (result.status !== 'quoted') throw new Error(`Expected a quote: ${JSON.stringify(result)}`);
  return result;
}
type Quoted = ReturnType<typeof quoted>;

function itemOf({ items }: Quoted, itemId: ItemId) {
  const found = items.find(({ finding }) => finding.itemId === itemId);
  if (!found) throw new Error(`No ${itemId}`);
  return found;
}
const open = ({ blocks }: Quoted) =>
  blocks.map((block) => ('itemId' in block ? block.itemId : block.rule));
/** What the web app sends: the values it shows, with a reason. */
const acceptanceOf = (shown: Quoted, itemId: ItemId, reason = 'The client has no cellar') => {
  const { current, quote } = itemOf(shown, itemId).finding;
  return { reason, current, quote };
};
async function conflict(send: Test, code: string) {
  const response = await send;
  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ error: { code } });
}
const money = (dollars: number) => ({ status: 'stated', value: dollars * 100 }) as const;

describe('the form', () => {
  it('asks 17 questions instead of 33 for the bakery, and shows what the policy says', async () => {
    const { questions, carriers, example } = await save(bakeryAnswers);
    expect(questions).toHaveLength(17);
    expect(questions.flatMap(({ neededBy }) => neededBy)).toHaveLength(33);
    expect(carriers.map(({ name }) => name)).toEqual(['Northgale', 'Brindlemoor', 'Ferrowick']);
    expect(questions.find(({ id }) => id === 'contents_value')?.hint).toEqual({
      itemId: 'contents',
      value: money(180_000),
    });
    expect(example).toEqual(bakeryAnswers);
  });

  it('starts without answers, and offers example answers only for the bakery', async () => {
    const view = submissionViewSchema.parse(
      (await visitor.get(`policies/${policyId}/submission`).expect(200)).body,
    );
    expect(view).toMatchObject({ answers: {}, currentPremiumCents: null });
    policyId = await visitor.confirmSample('wren-and-alder-studio');
    expect((await save({ currentPremiumCents: 100 })).example).toBeNull();
  });

  it('keeps what was not sent, and removes what is null', async () => {
    await save({ answers: { employees: 8, deep_frying: true }, currentPremiumCents: 5_00 });
    const view = await save({ answers: { employees: null, takes_cards: false } });
    expect(view.answers).toEqual({ deep_frying: true, takes_cards: false });
    expect(view.currentPremiumCents).toBe(5_00);
    expect((await save({ currentPremiumCents: null })).currentPremiumCents).toBeNull();
  });

  it('asks a follow-up only while its question has that answer', async () => {
    const ids = ({ questions }: Awaited<ReturnType<typeof save>>) => questions.map(({ id }) => id);
    expect(ids(await save({ answers: { business_type: 'bakery', deep_frying: true } }))).toContain(
      'fire_suppression',
    );
    await save({ answers: { fire_suppression: false } });
    const without = await save({ answers: { deep_frying: false } });
    expect(ids(without)).not.toContain('fire_suppression');
    // The old answer is kept for if it is asked again, but it must not decline anything now.
    expect(without.answers).toHaveProperty('fire_suppression', false);
    await save({ ...bakeryAnswers, answers: { ...answers, deep_frying: false } });
    expect((await quotes()).map(({ result }) => result.status)).toEqual([
      'quoted',
      'quoted',
      'quoted',
    ]);
  });

  it('refuses answers that no question has, without saving the rest', async () => {
    for (const bad of [
      { answers: { employees: 8, unknown_question: 1 } },
      { answers: { employees: 8, deep_frying: 'yes' } },
      { answers: { employees: 1.5 } },
      { answers: { employees: -1 } },
      { answers: { business_type: 'volcano' } },
      { answers: { 'a.b': 1 } },
      { answers: { $set: 1 } },
      { answers: JSON.parse('{"__proto__":1}') as object },
      { answers: {} },
      { currentPremiumCents: 0 },
      { currentPremiumCents: 1.5 },
      { surprise: true },
      {},
    ]) {
      const response = await visitor.patch(`policies/${policyId}/submission`, bad);
      expect(response.status, JSON.stringify(bad)).toBe(400);
    }
    expect((await save({ currentPremiumCents: 1 })).answers).toEqual({});
  });

  it('keeps every answer when they arrive together, also the very first', async () => {
    const entries = Object.entries(answers);
    await Promise.all(entries.map(([id, answer]) => save({ answers: { [id]: answer ?? null } })));
    expect((await save({ currentPremiumCents })).answers).toEqual(answers);
    expect(
      await database.collection('submissions').countDocuments({ policyId }),
      'one form for each policy',
    ).toBe(1);
  });
});

it('compares nothing until every value of the policy is confirmed', async () => {
  const { id } = await visitor.addSample('wren-and-alder-studio');
  for (const send of [
    visitor.get(`policies/${id}/submission`),
    visitor.patch(`policies/${id}/submission`, bakeryAnswers),
    visitor.get(`policies/${id}/quotes`),
    visitor.get(`policies/${id}/reviews/northgale`),
    visitor.put(`policies/${id}/reviews/northgale/endorsements/spoilage_50k`),
  ]) {
    await conflict(send, 'POLICY_NOT_CONFIRMED');
  }
});

describe('the quotes for the bakery', () => {
  beforeEach(() => save(bakeryAnswers));

  it('show the price, the difference from today and every kind of change', async () => {
    const all = await quotes();
    // By name and not by price, so the cheapest does not come first.
    expect(all.map(({ carrier }) => carrier.name)).toEqual([
      'Brindlemoor',
      'Ferrowick',
      'Northgale',
    ]);
    const [brindlemoor, ferrowick, northgale] = all.map(({ result }) => result);
    expect(northgale).toMatchObject({
      premiumCents: 2_576_00,
      differenceCents: -900_00,
      counts: { lost: 1, reduced: 2, unclear: 0, improved: 1, gained: 1 },
      problems: [
        { itemId: 'spoilage', result: 'reduced', current: money(50_000), quote: money(10_000) },
        { itemId: 'water_backup', result: 'lost' },
        {
          itemId: 'property_deductible',
          result: 'reduced',
          current: money(1_000),
          quote: money(2_500),
        },
      ],
      open: 3,
    });
    expect(brindlemoor).toMatchObject({
      premiumCents: 3_714_00,
      differenceCents: 238_00,
      counts: { lost: 0, reduced: 0, unclear: 0, improved: 1, gained: 0 },
      problems: [],
      open: 0,
    });
    expect(ferrowick).toMatchObject({
      premiumCents: 3_083_00,
      differenceCents: -393_00,
      counts: { lost: 0, reduced: 0, unclear: 1, improved: 2, gained: 0 },
      problems: [{ itemId: 'hired_non_owned_auto', result: 'unclear' }],
      open: 1,
    });
    const waiting = itemOf(await review('brindlemoor'), 'business_income_waiting_period');
    expect(waiting.finding).toMatchObject({
      result: 'improved',
      current: { value: 72 },
      quote: { value: 24 },
    });
  });

  it('have no difference without the price that the client pays today', async () => {
    await save({ currentPremiumCents: null });
    for (const { result } of await quotes())
      expect(result).toMatchObject({ differenceCents: null });
  });

  it('let one carrier decline or wait alone', async () => {
    const before = await quotes();
    await save({ answers: { sells_alcohol: true, driver_checks: null } });
    const [brindlemoor, ferrowick, northgale] = await quotes();
    expect(northgale?.result).toEqual({
      status: 'declined',
      reasons: ['Northgale does not insure businesses that sell or serve alcohol.'],
    });
    expect(brindlemoor?.result).toMatchObject({
      status: 'incomplete',
      missing: [{ id: 'driver_checks' }],
    });
    expect(ferrowick).toEqual(before[1]);
    // The review of a carrier without a quote says the same, and has nothing to decide.
    const declined = reviewViewSchema.parse((await visitor.get(at('northgale'))).body);
    expect(declined.result).toEqual(northgale?.result);
    await conflict(visitor.put(at('northgale', '/endorsements/spoilage_50k')), 'NO_QUOTE');
  });
});

describe('resolving', () => {
  beforeEach(() => save(bakeryAnswers));

  it('restores a cover for a price that was shown before', async () => {
    const before = await review('northgale');
    expect(itemOf(before, 'spoilage').restore).toEqual({
      offered: true,
      options: [
        {
          endorsementId: 'spoilage_25k',
          label: 'Spoilage increased to $25,000',
          matchesCurrent: false,
          makesWorse: [],
          changeCents: 80_00,
          premiumCents: 2_656_00,
        },
        {
          endorsementId: 'spoilage_50k',
          label: 'Spoilage increased to $50,000',
          matchesCurrent: true,
          makesWorse: [],
          changeCents: 185_00,
          premiumCents: 2_761_00,
        },
      ],
    });
    expect(itemOf(before, 'water_backup').restore).toMatchObject({ offered: false });

    const after = quoted((await visitor.put(at('northgale', '/endorsements/spoilage_50k'))).body);
    expect(after).toMatchObject({ premiumCents: 2_761_00, differenceCents: -715_00 });
    expect(itemOf(after, 'spoilage').finding.result).toBe('same');
    expect(open(after)).toEqual(['water_backup', 'property_deductible']);
    expect(await review('northgale')).toEqual(after);

    const removed = quoted(
      (await visitor.delete(at('northgale', '/endorsements/spoilage_50k'))).body,
    );
    expect(removed).toEqual(before);
  });

  it('replaces an endorsement for the same cover, even when both are added at once', async () => {
    await Promise.all(
      ['spoilage_25k', 'spoilage_50k', 'property_deductible_1k'].map((id) =>
        visitor.put(at('northgale', `/endorsements/${id}`)).expect(200),
      ),
    );
    const ids = (await review('northgale')).endorsements.map(({ id }) => id);
    expect(ids).toHaveLength(2);
    expect(ids).toContain('property_deductible_1k');
  });

  it('accepts a loss with a reason, and opens it again when that is withdrawn', async () => {
    const before = await review('northgale');
    const acceptance = acceptanceOf(before, 'water_backup');
    const path = at('northgale', '/acceptances/water_backup');
    const after = quoted((await visitor.put(path, acceptance).expect(200)).body);
    expect(itemOf(after, 'water_backup').acceptance).toEqual(acceptance);
    expect(open(after)).toEqual(['spoilage', 'property_deductible']);
    expect(quoted((await visitor.delete(path).expect(200)).body)).toEqual(before);
  });

  it('asks for the cover or for the acceptance, never for both', async () => {
    const shown = await review('northgale');
    await visitor
      .put(at('northgale', '/acceptances/spoilage'), acceptanceOf(shown, 'spoilage'))
      .expect(200);
    const after = quoted((await visitor.put(at('northgale', '/endorsements/spoilage_50k'))).body);
    expect(itemOf(after, 'spoilage').acceptance).toBeNull();
    // Removing it again must not bring an old acceptance back.
    const removed = await visitor.delete(at('northgale', '/endorsements/spoilage_50k'));
    expect(open(quoted(removed.body))).toContain('spoilage');
  });

  it('refuses an acceptance of other values than the ones now', async () => {
    const shown = await review('northgale');
    const path = at('northgale', '/acceptances/spoilage');
    const acceptance = acceptanceOf(shown, 'spoilage');
    for (const outdated of [
      { ...acceptance, quote: money(25_000) },
      { ...acceptance, current: money(25_000) },
      { ...acceptance, quote: { status: 'not_included' } },
    ]) {
      await conflict(visitor.put(path, outdated), 'VALUES_CHANGED');
    }
    expect(open(await review('northgale'))).toContain('spoilage');
  });

  it('refuses to accept what is not a loss', async () => {
    const northgale = await review('northgale');
    const ferrowick = await review('ferrowick');
    for (const [carrierId, shown, itemId] of [
      ['northgale', northgale, 'contents'],
      ['northgale', northgale, 'cyber'],
      ['ferrowick', ferrowick, 'hired_non_owned_auto'],
    ] as const) {
      const path = at(carrierId, `/acceptances/${itemId}`);
      await conflict(visitor.put(path, acceptanceOf(shown, itemId)), 'NOTHING_TO_ACCEPT');
    }
  });

  it('is ready for the client once a value that the carrier left out is supplied', async () => {
    const before = await review('ferrowick');
    expect(itemOf(before, 'hired_non_owned_auto')).toMatchObject({
      canSupply: true,
      isSupplied: false,
    });
    const path = at('ferrowick', '/supplied/hired_non_owned_auto');
    const same = quoted((await visitor.put(path, money(1_000_000)).expect(200)).body);
    expect(itemOf(same, 'hired_non_owned_auto')).toMatchObject({
      canSupply: true,
      isSupplied: true,
      finding: { result: 'same' },
    });
    expect(same.blocks).toEqual([]);
    const lower = quoted((await visitor.put(path, money(300_000)).expect(200)).body);
    expect(open(lower)).toEqual(['hired_non_owned_auto']);
    expect(itemOf(lower, 'hired_non_owned_auto').finding.result).toBe('reduced');
    expect(quoted((await visitor.delete(path).expect(200)).body)).toEqual(before);
  });

  it('refuses to supply a value that the carrier states, or no value', async () => {
    await conflict(
      visitor.put(at('northgale', '/supplied/spoilage'), money(50_000)),
      'ALREADY_STATED',
    );
    const path = at('ferrowick', '/supplied/hired_non_owned_auto');
    await visitor.put(path, { status: 'unknown' }).expect(400);
    await visitor.put(path, { status: 'stated', value: true }).expect(400);
  });

  it('cannot supply a value that the current policy is missing', async () => {
    visitor = await Visitor.withDemo(app);
    policyId = await visitor.confirmSample(BAKERY, { spoilage: { status: 'unknown' } });
    await save(bakeryAnswers);
    const shown = await review('northgale');
    expect(itemOf(shown, 'spoilage')).toMatchObject({
      finding: { result: 'unclear', current: { status: 'unknown' } },
      canSupply: false,
    });
    await visitor.put(at('northgale', '/supplied/spoilage'), money(50_000)).expect(409);
  });

  it('keeps every decision when several arrive together', async () => {
    const shown = await review('northgale');
    await Promise.all([
      visitor.put(at('northgale', '/endorsements/spoilage_50k')).expect(200),
      ...(['water_backup', 'property_deductible'] as const).map((itemId) =>
        visitor
          .put(at('northgale', `/acceptances/${itemId}`), acceptanceOf(shown, itemId))
          .expect(200),
      ),
    ]);
    expect((await review('northgale')).blocks).toEqual([]);
    expect(await database.collection('reviews').countDocuments({ policyId })).toBe(1);
  });

  it('keeps the decisions of each carrier apart', async () => {
    const brindlemoor = await review('brindlemoor');
    const auto = { status: 'stated', value: 1_000_000_00 };
    await visitor.put(at('ferrowick', '/supplied/hired_non_owned_auto'), auto).expect(200);
    await visitor.put(at('northgale', '/endorsements/spoilage_50k')).expect(200);
    expect(await review('brindlemoor')).toEqual(brindlemoor);
    const listed = await quotes();
    const others = listed.filter(({ carrier }) => carrier.id !== 'northgale');
    expect(others.map(({ result }) => result)).toMatchObject([
      { premiumCents: 3_714_00, endorsements: [], open: 0 },
      { premiumCents: 3_083_00, endorsements: [], open: 0 },
    ]);
    const summary = listed.find(({ carrier }) => carrier.id === 'northgale');
    expect(summary?.result).toMatchObject({
      premiumCents: 2_761_00,
      endorsements: ['Spoilage increased to $50,000'],
      open: 2,
    });
  });

  it('stores decisions, and no price or finding', async () => {
    await visitor.put(at('northgale', '/endorsements/spoilage_50k')).expect(200);
    const stored = await database.collection('reviews').findOne({ policyId });
    expect(Object.keys(stored ?? {}).sort()).toEqual(
      ['__v', '_id', 'carrierId', 'endorsements', 'expiresAt', 'policyId', 'workspaceId'].sort(),
    );
  });
});

describe('a change after the decisions', () => {
  const correct = async (itemId: ItemId, value: Policy[ItemId]) => {
    const body = (await visitor.get(`policies/${policyId}`)).body as {
      items: Record<ItemId, { value: unknown }>;
    };
    await visitor
      .patch(`policies/${policyId}`, { itemId, read: body.items[itemId].value, value })
      .expect(200);
  };

  /** Every loss of Northgale accepted, so that nothing is open. */
  beforeEach(async () => {
    await save(bakeryAnswers);
    const shown = await review('northgale');
    for (const itemId of ['spoilage', 'water_backup', 'property_deductible'] as const) {
      await visitor
        .put(at('northgale', `/acceptances/${itemId}`), acceptanceOf(shown, itemId))
        .expect(200);
    }
    expect((await review('northgale')).blocks).toEqual([]);
  });

  it('of a policy value opens that item again, and only that one', async () => {
    await correct('spoilage', money(75_000));
    const after = await review('northgale');
    expect(open(after)).toEqual(['spoilage']);
    // Kept to show the agent what was accepted before.
    expect(itemOf(after, 'spoilage').acceptance?.current).toEqual(money(50_000));
  });

  it('of an answer opens what it makes worse, and changes the price', async () => {
    await save({ answers: { contents_value: 150_000_00 } });
    const after = await review('northgale');
    expect(open(after)).toEqual(['contents']);
    expect(after.premiumCents).not.toBe(2_576_00);
    expect(itemOf(after, 'contents').restore).toMatchObject({
      offered: false,
      question: 'contents_value',
    });
    const path = at('northgale', '/acceptances/contents');
    await visitor.put(path, acceptanceOf(after, 'contents')).expect(200);
    await save({ answers: { contents_value: 120_000_00 } });
    expect(open(await review('northgale'))).toEqual(['contents']);
  });

  it('of an endorsement opens a loss that was accepted at another value', async () => {
    const shown = quoted((await visitor.put(at('northgale', '/endorsements/spoilage_25k'))).body);
    expect(open(shown)).toEqual(['spoilage']);
  });
});

describe('who and what may ask', () => {
  it('hides everything from another workspace', async () => {
    await save(bakeryAnswers);
    const shown = await review('northgale');
    const other = await Visitor.withDemo(app);
    const responses = await Promise.all([
      other.get(`policies/${policyId}/submission`),
      other.patch(`policies/${policyId}/submission`, { currentPremiumCents: 1 }),
      other.get(`policies/${policyId}/quotes`),
      other.get(at('northgale')),
      other.put(at('northgale', '/endorsements/spoilage_50k')),
      other.delete(at('northgale', '/endorsements/spoilage_50k')),
      other.put(at('northgale', '/acceptances/spoilage'), acceptanceOf(shown, 'spoilage')),
      other.delete(at('northgale', '/acceptances/spoilage')),
      other.put(at('ferrowick', '/supplied/hired_non_owned_auto'), money(1)),
      other.delete(at('ferrowick', '/supplied/hired_non_owned_auto')),
    ]);
    expect(responses.map(({ status }) => status)).toEqual(responses.map(() => 404));
    expect(await review('northgale')).toEqual(shown);
  });

  it('answers an unknown carrier, endorsement or item with a 4xx', async () => {
    await save(bakeryAnswers);
    const body = acceptanceOf(await review('northgale'), 'spoilage');
    for (const [send, status] of [
      [visitor.get(at('nobody')), 404],
      [visitor.get(at('__proto__')), 404],
      [visitor.get('policies/nonsense/quotes'), 404],
      [visitor.put(at('nobody', '/endorsements/spoilage_50k')), 404],
      [visitor.put(at('northgale', '/endorsements/nothing')), 404],
      [visitor.put(at('northgale', '/endorsements/cyber_50k')), 404],
      [visitor.put(at('northgale', '/endorsements/__proto__')), 404],
      [visitor.put(at('northgale', '/endorsements/a.b')), 404],
      [visitor.delete(at('northgale', '/endorsements/nothing')), 404],
      [visitor.put(at('northgale', '/acceptances/nothing'), body), 400],
      [visitor.put(at('northgale', '/acceptances/__proto__'), body), 400],
      [visitor.put(at('northgale', '/acceptances/$set'), body), 400],
      [visitor.delete(at('northgale', '/acceptances/constructor')), 400],
      [visitor.put(at('northgale', '/supplied/nothing'), money(1)), 400],
      [visitor.delete(at('northgale', '/supplied/nothing')), 400],
    ] as const) {
      const response = await send;
      expect(response.status, response.request.url).toBe(status);
    }
  });

  it('refuses a body that is too big or has the wrong form', async () => {
    await save(bakeryAnswers);
    const shown = await review('northgale');
    const path = at('northgale', '/acceptances/spoilage');
    for (const reason of ['', '   ', '...', 'a'.repeat(501)]) {
      await visitor.put(path, acceptanceOf(shown, 'spoilage', reason)).expect(400);
    }
    await visitor.put(path, {}).expect(400);
    await visitor.put(path, { ...acceptanceOf(shown, 'spoilage'), extra: 1 }).expect(400);
    const huge = 'a'.repeat(200_000);
    await visitor.put(path, acceptanceOf(shown, 'spoilage', huge)).expect(413);
    await visitor
      .patch(`policies/${policyId}/submission`, { answers: { business_type: huge } })
      .expect(413);
    const many = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`q${i}`, 1]));
    await visitor.patch(`policies/${policyId}/submission`, { answers: many }).expect(400);
  });
});

describe('another set of carriers', () => {
  /** Northgale under another name, with a question of its own. */
  const fourth = {
    ...(carriers[0] as Carrier),
    id: 'fourth',
    name: 'Fourth',
    questions: [{ ask: { id: 'has_generator', text: 'Is there a generator?', type: 'yes_no' } }],
    declines: [],
    cover: { ...(carriers[0] as Carrier).cover, contents: money(180_000) },
    rating: { baseCents: 1_000_00, perThousand: [], adjustments: [], minimumCents: 0 },
  } satisfies Carrier;

  const withCarriers = async (list: readonly Carrier[], run: () => Promise<void>) => {
    const other = await startTestApi(mongod.uri, limits, [], list);
    try {
      visitor = await Visitor.withDemo(other);
      policyId = await visitor.confirmSample(BAKERY);
      await run();
    } finally {
      await other.close();
    }
  };

  it('adds a fourth carrier to the form, the quotes and the reviews', () =>
    withCarriers([...carriers, fourth], async () => {
      const { questions } = await save(bakeryAnswers);
      expect(questions.at(-1)).toMatchObject({ id: 'has_generator', neededBy: ['fourth'] });
      expect((await quotes())[2]).toMatchObject({
        carrier: { name: 'Fourth' },
        result: { status: 'incomplete' },
      });
      await save({ answers: { has_generator: true } });
      const result = quoted((await visitor.put(at('fourth', '/endorsements/spoilage_50k'))).body);
      expect(result.premiumCents).toBe(1_185_00);
    }));

  it('shows the other quotes when one carrier fails', async () => {
    const broken: Carrier = {
      ...fourth,
      get rating(): never {
        throw new Error('secret detail');
      },
    };
    const logged = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    await withCarriers([broken, ...carriers], async () => {
      await save({ answers: { ...bakeryAnswers.answers, has_generator: true } });
      const all = await quotes();
      expect(all.map(({ result }) => result.status)).toEqual([
        'quoted',
        'quoted',
        'failed',
        'quoted',
      ]);
      const body = reviewViewSchema.parse((await visitor.get(at('fourth')).expect(200)).body);
      expect(body.result).toEqual({ status: 'failed' });
    });
    expect(logged.mock.calls.join()).toContain('Quoting fourth failed');
    logged.mockRestore();
  });
});

it('compares all 18 items', async () => {
  await save(bakeryAnswers);
  const { items } = await review('northgale');
  expect(items.map(({ finding }) => finding.itemId).sort()).toEqual([...itemIds].sort());
});
