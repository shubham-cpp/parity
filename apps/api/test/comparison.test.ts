import { carriers, juniperStreetBakery } from '@parity/carriers';
import type { Carrier } from '@parity/carriers';
import { quotesViewSchema, reviewViewSchema, submissionViewSchema } from '@parity/contracts';
import type { QuotesView, SaveSubmission } from '@parity/contracts';
import { itemIds } from '@parity/coverage';
import type { ItemId, Policy } from '@parity/coverage';
import { samples } from '@parity/samples';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { printedPremium } from '../src/comparison/submissions.service.js';
import type { Env } from '../src/env.js';
import { refused, startTestApi, startTestServer, Visitor } from './api.js';
import type { TestServer } from './api.js';

const BAKERY = 'juniper-street-bakery';
const { answers, currentPremiumCents } = juniperStreetBakery;
const bakeryAnswers = { answers, currentPremiumCents } as SaveSubmission;

let server: TestServer;
let visitor: Visitor;
let policyId: string;

const limits: Partial<Env> = { WORKSPACES_PER_HOUR: 1000 };

beforeAll(async () => {
  server = await startTestServer(limits);
});
afterAll(() => server.stop());
beforeEach(async () => {
  visitor = await Visitor.withDemo(server.app);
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
const because = { reason: 'The client has no cellar' };
const accept = async (carrierId: string, ...items: ItemId[]) => {
  for (const itemId of items) {
    await visitor.put(at(carrierId, `/acceptances/${itemId}`), because).expect(200);
  }
};
/** Changes a confirmed value of the current policy. */
const correct = async (itemId: ItemId, value: Policy[ItemId], by = visitor) => {
  const { items } = await by.policy(policyId);
  const change = { itemId, read: items[itemId].value, value };
  await by.patch(`policies/${policyId}`, change).expect(200);
};
const stored = () =>
  server.database.collection('policies').findOne({ title: 'Juniper Street Bakery' });
const money = (dollars: number) => ({ status: 'stated', value: dollars * 100 }) as const;

describe('the premium printed on a policy', () => {
  it.each<[string[], number | null]>([
    [['Annual premium: $3,476'], 3_476_00],
    [['Total annual premium $3,230', 'For an additional premium of $85 more'], 3_230_00],
    [['Liability premium: $620. Total premium for all coverages: $1,285.50.'], 1_285_50],
    [['Annual premium: $3,476', 'Annual premium: $3,500'], null],
    [['Annual premium:', '$3,476'], null],
    [['Annual premium: $0'], null],
    [['Additional premium: $85'], null],
  ])('%j: %s', (pages, expected) => {
    expect(printedPremium(pages)).toBe(expected);
  });

  it('is found in every sample, and is no answer', async () => {
    for (const { id } of samples) {
      const { pages } = await visitor.openSample(id);
      expect(printedPremium(pages), id).toBeGreaterThan(1_000_00);
    }
    const view = submissionViewSchema.parse(
      (await visitor.get(`policies/${policyId}/submission`).expect(200)).body,
    );
    expect(view).toMatchObject({ printedPremiumCents: 3_476_00, currentPremiumCents: null });
  });
});

describe('the form', () => {
  it('asks 17 questions instead of 33 for the bakery, and shows what the policy says', async () => {
    const { questions, carriers: quoting, example } = await save(bakeryAnswers);
    expect(questions).toHaveLength(17);
    expect(questions.flatMap(({ neededBy }) => neededBy)).toHaveLength(33);
    expect(quoting.map(({ name }) => name)).toEqual(['Northgale', 'Brindlemoor', 'Ferrowick']);
    expect(questions.find(({ id }) => id === 'contents_value')?.hint).toEqual({
      itemId: 'contents',
      value: money(180_000),
      isSameAmount: true,
    });
    expect(example).toEqual(bakeryAnswers);
  });

  it('says where each question belongs, and which one brought it up', async () => {
    const { chapters, questions } = await save(bakeryAnswers);
    expect(chapters.map(({ title }) => title)).toEqual([
      'The business',
      'Property',
      'Food and kitchen',
      'People and driving',
    ]);
    const ids = new Set(chapters.map(({ id }) => id));
    expect(questions.every(({ chapter }) => ids.has(chapter))).toBe(true);
    expect(questions.find(({ id }) => id === 'deep_frying')).toMatchObject({
      chapter: 'food',
      followUp: { question: 'business_type', because: 'Because the business sells food' },
    });
    expect(questions.find(({ id }) => id === 'business_type')?.followUp).toBeNull();
    // The limit for spoilage is not what the refrigerated inventory is worth.
    const same = questions.filter(({ hint }) => hint?.isSameAmount);
    expect(same.map(({ id }) => id)).toEqual(['contents_value']);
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
    const cafe = { business_type: 'cafe', deep_frying: true };
    expect(ids(await save({ answers: cafe }))).toContain('fire_suppression');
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

  it('gives no hint where the policy does not say', async () => {
    await save(bakeryAnswers);
    await correct('contents', { status: 'unknown' });
    const { questions } = await save({ currentPremiumCents: 1 });
    expect(questions.find(({ id }) => id === 'contents_value')?.hint).toBeNull();
  });
});

it('compares nothing until every value of the policy is confirmed', async () => {
  const { id, title } = await visitor.addSample('wren-and-alder-studio');
  for (const send of [
    visitor.get(`policies/${id}/submission`),
    visitor.patch(`policies/${id}/submission`, bakeryAnswers),
    visitor.get(`policies/${id}/quotes`),
    visitor.get(`policies/${id}/reviews/northgale`),
    visitor.put(`policies/${id}/reviews/northgale/endorsements/spoilage_50k`),
  ]) {
    refused(await send, 'POLICY_NOT_CONFIRMED');
  }
  // Answers that were stored all the same would count as soon as the policy is confirmed.
  expect(
    await server.database.collection('policies').findOne({ title }, { sort: { _id: -1 } }),
  ).toMatchObject({
    answers: {},
    revision: 0,
  });
});

it('says on every page whether a carrier still needs an answer', async () => {
  const needsAnswers = async () => {
    const policy = await visitor.policy(policyId);
    const { quotes: list, ...ref } = quotesViewSchema.parse(
      (await visitor.get(`policies/${policyId}/quotes`)).body,
    );
    const isIncomplete = list.some(({ result }) => result.status === 'incomplete');
    const one = reviewViewSchema.parse((await visitor.get(at('northgale'))).body);
    expect([policy.needsAnswers, one.needsAnswers]).toEqual([ref.needsAnswers, ref.needsAnswers]);
    expect(ref.needsAnswers).toBe(isIncomplete);
    return ref.needsAnswers;
  };
  expect(await needsAnswers()).toBe(true);
  await save(bakeryAnswers);
  expect(await needsAnswers()).toBe(false);
  // Before the policy is confirmed, nothing can be quoted.
  const { id } = await visitor.addSample('wren-and-alder-studio');
  expect((await visitor.policy(id)).needsAnswers).toBe(true);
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
      worstOpen: { itemId: 'spoilage', restoreCents: 185_00 },
      open: 3,
    });
    expect(brindlemoor).toMatchObject({
      premiumCents: 3_714_00,
      differenceCents: 238_00,
      counts: { lost: 0, reduced: 0, unclear: 0, improved: 1, gained: 0 },
      problems: [],
      worstOpen: null,
      open: 0,
    });
    expect(ferrowick).toMatchObject({
      premiumCents: 3_083_00,
      differenceCents: -393_00,
      counts: { lost: 0, reduced: 0, unclear: 1, improved: 2, gained: 0 },
      problems: [{ itemId: 'hired_non_owned_auto', result: 'unclear' }],
      worstOpen: { itemId: 'hired_non_owned_auto', restoreCents: null },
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
    for (const { result } of await quotes()) {
      expect(result).toMatchObject({ differenceCents: null });
    }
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
    refused(await visitor.put(at('northgale', '/endorsements/spoilage_50k')), 'NO_QUOTE');
  });
});

describe('resolving', () => {
  beforeEach(() => save(bakeryAnswers));

  it('restores coverage for a price that was shown before', async () => {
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

  it('replaces an endorsement for the same coverage, and keeps the others', async () => {
    for (const id of ['spoilage_25k', 'property_deductible_1k', 'spoilage_50k', 'spoilage_50k']) {
      await visitor.put(at('northgale', `/endorsements/${id}`)).expect(200);
    }
    const ids = (await review('northgale')).endorsements.map(({ id }) => id);
    expect(ids.toSorted()).toEqual(['property_deductible_1k', 'spoilage_50k']);
  });

  it('accepts a loss with a reason, and opens it again when that is withdrawn', async () => {
    const before = await review('northgale');
    const path = at('northgale', '/acceptances/spoilage');
    const after = quoted((await visitor.put(path, because).expect(200)).body);
    expect(itemOf(after, 'spoilage').acceptedBecause).toBe(because.reason);
    expect(open(after)).toEqual(['water_backup', 'property_deductible']);
    const [, , northgale] = await quotes();
    expect(northgale?.result).toMatchObject({
      open: 2,
      problems: { length: 3 },
      worstOpen: { itemId: 'water_backup', restoreCents: null },
    });
    expect(quoted((await visitor.delete(path).expect(200)).body)).toEqual(before);
  });

  it('restores coverage or asks to accept the loss, never both', async () => {
    await accept('northgale', 'spoilage');
    const after = quoted((await visitor.put(at('northgale', '/endorsements/spoilage_50k'))).body);
    expect(itemOf(after, 'spoilage').acceptedBecause).toBeNull();
    // Removing it again must not bring an old acceptance back.
    const removed = await visitor.delete(at('northgale', '/endorsements/spoilage_50k'));
    expect(open(quoted(removed.body))).toContain('spoilage');
  });

  it('refuses to accept what is not a loss', async () => {
    for (const [carrierId, itemId] of [
      ['northgale', 'contents'],
      ['northgale', 'cyber'],
      ['ferrowick', 'hired_non_owned_auto'], // the quote does not say, so the carrier has to
    ] as const) {
      const path = at(carrierId, `/acceptances/${itemId}`);
      refused(await visitor.put(path, because), 'NOTHING_TO_ACCEPT');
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
    refused(
      await visitor.put(at('northgale', '/supplied/spoilage'), money(50_000)),
      'ALREADY_STATED',
    );
    const path = at('ferrowick', '/supplied/hired_non_owned_auto');
    await visitor.put(path, { status: 'unknown' }).expect(400);
    await visitor.put(path, { status: 'stated', value: true }).expect(400);
    await visitor.put(path, money(1_000_000_001)).expect(400);
  });

  it('cannot supply a value that the current policy is missing', async () => {
    visitor = await Visitor.withDemo(server.app);
    policyId = await visitor.confirmSample(BAKERY, { spoilage: { status: 'unknown' } });
    await save(bakeryAnswers);
    const shown = await review('northgale');
    expect(itemOf(shown, 'spoilage')).toMatchObject({
      finding: { result: 'unclear', current: { status: 'unknown' } },
      canSupply: false,
    });
    await visitor.put(at('northgale', '/supplied/spoilage'), money(50_000)).expect(409);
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

  it('stores decisions, and no price', async () => {
    await server.database.collection('policies').deleteMany({});
    policyId = await visitor.confirmSample(BAKERY);
    await save(bakeryAnswers);
    await visitor.put(at('northgale', '/endorsements/spoilage_50k')).expect(200);
    expect((await stored())?.reviews).toEqual({
      northgale: { endorsements: ['spoilage_50k'], supplied: {}, accepted: {} },
    });
  });

  it('reports a price that cannot be right', async () => {
    const [northgale] = carriers as [Carrier];
    const wrong = { ...northgale, rating: { ...northgale.rating, baseCents: -9_000_00 } };
    wrong.rating.minimumCents = -9_000_00;
    const other = await startTestApi(server.mongod.uri, limits, [], [wrong, ...carriers.slice(1)]);
    try {
      const response = await visitor.on(other).get(at('northgale'));
      // The reply itself says that no price is below zero, so this is read without its schema.
      expect(response.body).toMatchObject({
        result: { blocks: expect.arrayContaining([{ rule: 'premium_invalid' }]) as unknown },
      });
    } finally {
      await other.close();
    }
  });
});

describe('a policy that does not say what the client has', () => {
  it('can become ready when the client accepts that, without an invented value', async () => {
    policyId = await visitor.confirmSample('fernhollow-books');
    await save({
      answers: {
        ...answers,
        business_type: 'shop',
        years_trading: 6,
        annual_sales: 410_000_00,
        contents_value: 90_000_00,
        claims_last_3_years: 1,
      },
      currentPremiumCents: 1_950_00,
    });
    const before = await review('northgale');
    const item = itemOf(before, 'business_income_waiting_period');
    expect(item).toMatchObject({
      finding: { result: 'unclear', current: { status: 'unknown' } },
      canSupply: false,
      restore: null,
    });
    for (const itemId of open(before) as ItemId[]) {
      expect(itemOf(before, itemId).canSupply, itemId).toBe(false);
      await accept('northgale', itemId);
    }
    const ready = await review('northgale');
    expect(ready.blocks).toEqual([]);
    // It stays as unknown as it was.
    expect(itemOf(ready, 'business_income_waiting_period').finding).toEqual(item.finding);
  });

  it('opens again when the insurer has told the agent', async () => {
    await save(bakeryAnswers);
    await correct('spoilage', { status: 'unknown' });
    await accept('northgale', 'spoilage');
    await correct('spoilage', money(50_000));
    expect(open(await review('northgale'))).toContain('spoilage');
  });
});

describe('a page that shows an older state', () => {
  /** The same person in a second window, which does not see what the first one does. */
  let old: Visitor;
  beforeEach(async () => {
    await save(bakeryAnswers);
    old = visitor.on(server.app);
    await review('northgale', old);
  });

  it('cannot undo a corrected policy value, and so hide a loss', async () => {
    const shown = await old.policy(policyId);
    await correct('spoilage', money(75_000));
    const { value } = shown.items.spoilage;
    const undo = old.patch(`policies/${policyId}`, { itemId: 'spoilage', read: value, value });
    refused(await undo, 'CASE_CHANGED');
    expect(itemOf(await review('northgale'), 'spoilage').finding.current).toEqual(money(75_000));
  });

  it('cannot change anything, whatever it sends', async () => {
    await save({ answers: { contents_value: 150_000_00 } });
    const before = await stored();
    for (const send of [
      old.patch(`policies/${policyId}/submission`, { answers: { employees: 80 } }),
      old.put(at('northgale', '/acceptances/spoilage'), because),
      old.delete(at('northgale', '/acceptances/spoilage')),
      old.put(at('northgale', '/endorsements/spoilage_50k')),
      old.delete(at('northgale', '/endorsements/spoilage_50k')),
      old.put(at('ferrowick', '/supplied/hired_non_owned_auto'), money(1_000_000)),
      old.delete(at('ferrowick', '/supplied/hired_non_owned_auto')),
    ]) {
      refused(await send, 'CASE_CHANGED');
    }
    expect(await stored()).toEqual(before);
  });

  it('is told that something changed, and not that its decision makes no sense', async () => {
    await correct('spoilage', money(10_000)); // no loss anymore
    refused(await old.put(at('northgale', '/acceptances/spoilage'), because), 'CASE_CHANGED');
  });

  it('cannot change something after a revision that does not exist yet', async () => {
    const path = `policies/${policyId}/submission?revision=999`;
    refused(await visitor.patch(path, { currentPremiumCents: 1 }), 'CASE_CHANGED');
  });

  it('loses when both arrive at the same moment, and nothing is half saved', async () => {
    for (let run = 0; run < 15; run++) {
      const { answers: before } = await save({ answers: { employees: 8 } });
      await old.get(`policies/${policyId}/submission`).expect(200);
      const replies = await Promise.all([
        visitor.patch(`policies/${policyId}/submission`, { answers: { employees: 9 } }),
        old.put(at('northgale', '/acceptances/spoilage'), because),
      ]);
      expect(replies.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([200, 409]);
      const isAnswered = replies[0].status === 200;
      const { answers: after } = submissionViewSchema.parse(
        (await visitor.get(`policies/${policyId}/submission`)).body,
      );
      expect(after).toEqual({ ...before, employees: isAnswered ? 9 : 8 });
      const { acceptedBecause } = itemOf(await review('northgale'), 'spoilage');
      expect(acceptedBecause !== null).toBe(!isAnswered);
      await visitor.delete(at('northgale', '/acceptances/spoilage')).expect(200);
    }
  });
});

describe('a change after the decisions', () => {
  /** Every loss of Northgale accepted, so that nothing is open. */
  beforeEach(async () => {
    await save(bakeryAnswers);
    await accept('northgale', 'spoilage', 'water_backup', 'property_deductible');
    expect((await review('northgale')).blocks).toEqual([]);
  });

  it('of a policy value opens that item again, and only that one', async () => {
    await correct('spoilage', money(75_000));
    const after = await review('northgale');
    expect(open(after)).toEqual(['spoilage']);
    expect(itemOf(after, 'spoilage').acceptedBecause).toBeNull();
    // Setting it back must not bring the old acceptance back.
    await correct('spoilage', money(50_000));
    expect(open(await review('northgale'))).toEqual(['spoilage']);
  });

  it('of how much a loss matters opens it, although no amount changed', async () => {
    await save({ answers: { property_below_ground: true } });
    const after = await review('northgale');
    expect(open(after)).toEqual(['water_backup']);
    expect(itemOf(after, 'water_backup').finding.materiality).toBe('high');
    await save({ answers: { property_below_ground: false } });
    expect(open(await review('northgale'))).toEqual(['water_backup']);
  });

  it('that declines the client ends every acceptance, and a missing answer does not', async () => {
    await save({ answers: { takes_cards: null } });
    expect((await quotes())[2]?.result.status).toBe('incomplete');
    await save({ answers: { takes_cards: true } });
    expect((await review('northgale')).blocks).toEqual([]);
    await save({ answers: { sells_alcohol: true } });
    await save({ answers: { sells_alcohol: false } });
    expect(open(await review('northgale'))).toHaveLength(3);
  });

  it('keeps what it does not touch', async () => {
    await save({ currentPremiumCents: 1_00 });
    await correct('cyber', money(10_000));
    expect(open(await review('northgale'))).toEqual([]);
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
    await accept('northgale', 'contents');
    await save({ answers: { contents_value: 120_000_00 } });
    expect(open(await review('northgale'))).toEqual(['contents']);
  });

  it('of an endorsement opens a loss that was accepted at another value', async () => {
    const shown = quoted((await visitor.put(at('northgale', '/endorsements/spoilage_25k'))).body);
    expect(open(shown)).toEqual(['spoilage']);
  });

  describe('to a value that the carrier gave', () => {
    const item = async () => itemOf(await review('ferrowick'), 'hired_non_owned_auto');
    beforeEach(() =>
      visitor.put(at('ferrowick', '/supplied/hired_non_owned_auto'), money(1_000_000)).expect(200),
    );

    it('asks for it again when the carrier would have other answers', async () => {
      await save({ answers: { employees: 80 } });
      const unclear = {
        finding: { result: 'unclear' },
        canSupply: true,
        isSupplied: false,
        suppliedBefore: money(1_000_000),
      };
      expect(await item()).toMatchObject(unclear);
      // The old answer does not bring it back by itself either.
      await save({ answers: { employees: 8 } });
      expect(await item()).toMatchObject(unclear);
      await visitor
        .put(at('ferrowick', '/supplied/hired_non_owned_auto'), money(1_000_000))
        .expect(200);
      expect(await item()).toMatchObject({ isSupplied: true, suppliedBefore: null });
    });

    it('keeps it when only another carrier asks that, or an endorsement is added', async () => {
      const other = (await save({ currentPremiumCents: 1 })).questions.find(
        ({ neededBy, type }) => !neededBy.includes('ferrowick') && type === 'yes_no',
      );
      if (!other) throw new Error('Ferrowick asks everything');
      await save({ answers: { [other.id]: !answers[other.id] } });
      expect(await item()).toMatchObject({ isSupplied: true });
      const [endorsement] = carriers.find(({ id }) => id === 'ferrowick')?.endorsements ?? [];
      await visitor.put(at('ferrowick', `/endorsements/${endorsement?.id ?? ''}`)).expect(200);
      expect(await item()).toMatchObject({ isSupplied: true });
    });
  });
});

describe('who and what may ask', () => {
  it('hides everything from another workspace', async () => {
    await save(bakeryAnswers);
    const shown = await review('northgale');
    const other = await Visitor.withDemo(server.app);
    const responses = await Promise.all([
      other.get(`policies/${policyId}/submission`),
      other.patch(`policies/${policyId}/submission`, { currentPremiumCents: 1 }),
      other.get(`policies/${policyId}/quotes`),
      other.get(at('northgale')),
      other.put(at('northgale', '/endorsements/spoilage_50k')),
      other.delete(at('northgale', '/endorsements/spoilage_50k')),
      other.put(at('northgale', '/acceptances/spoilage'), because),
      other.delete(at('northgale', '/acceptances/spoilage')),
      other.put(at('ferrowick', '/supplied/hired_non_owned_auto'), money(1)),
      other.delete(at('ferrowick', '/supplied/hired_non_owned_auto')),
    ]);
    expect(responses.map(({ status }) => status)).toEqual(responses.map(() => 404));
    expect(await review('northgale')).toEqual(shown);
  });

  it('answers an unknown carrier, endorsement or item with a 4xx', async () => {
    await save(bakeryAnswers);
    const body = because;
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
    const path = at('northgale', '/acceptances/spoilage');
    for (const reason of ['', ' '.repeat(20), '.'.repeat(20), 'Too short', 'a'.repeat(501)]) {
      await visitor.put(path, { reason }).expect(400);
    }
    await visitor.put(path, {}).expect(400);
    await visitor.put(path, { ...because, extra: 1 }).expect(400);
    const huge = 'a'.repeat(200_000);
    await visitor.put(path, { reason: huge }).expect(413);
    await visitor
      .patch(`policies/${policyId}/submission`, { answers: { business_type: huge } })
      .expect(413);
    const many = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`q${i}`, 1]));
    await visitor.patch(`policies/${policyId}/submission`, { answers: many }).expect(400);
  });
});

it('answers 400 when a body is missing', async () => {
  await save(bakeryAnswers);
  for (const path of [
    at('northgale', '/acceptances/spoilage'),
    at('ferrowick', '/supplied/hired_non_owned_auto'),
  ]) {
    await visitor.putNothing(path).expect(400);
  }
});

describe('another set of carriers', () => {
  /** Northgale under another name, with a question of its own. */
  const fourth = {
    ...(carriers[0] as Carrier),
    id: 'fourth',
    name: 'Fourth',
    questions: [
      {
        ask: {
          id: 'has_generator',
          text: 'Is there a generator?',
          clientText: 'Do you have a generator?',
          chapter: 'property',
          type: 'yes_no',
        },
      },
    ],
    declines: [],
    cover: { ...(carriers[0] as Carrier).cover, contents: money(180_000) },
    rating: { baseCents: 1_000_00, perThousand: [], adjustments: [], minimumCents: 0 },
  } satisfies Carrier;

  const withCarriers = async (list: readonly Carrier[], run: () => Promise<void>) => {
    const other = await startTestApi(server.mongod.uri, limits, [], list);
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
      expect(questions.at(-1)).toMatchObject({
        id: 'has_generator',
        chapter: 'property',
        neededBy: ['fourth'],
      });
      expect((await quotes())[2]).toMatchObject({
        carrier: { name: 'Fourth' },
        result: { status: 'incomplete' },
      });
      await save({ answers: { has_generator: true } });
      const result = quoted((await visitor.put(at('fourth', '/endorsements/spoilage_50k'))).body);
      expect(result.premiumCents).toBe(1_185_00);
    }));

  it('names no price to restore a loss that would make something else worse', () => {
    const endorsement = (id: string, priceCents: number, sets: Partial<Policy>) => ({
      id,
      label: id,
      priceCents,
      sets,
    });
    const swapping: Carrier = {
      ...fourth,
      cover: { ...fourth.cover, property_deductible: money(1_000) }, // leaves one loss
      endorsements: [
        endorsement('water', 90_00, { water_backup: money(25_000), cyber: money(50_000) }),
        // Cheaper, but it takes the place of the one above.
        endorsement('cheap', 100_00, { spoilage: money(50_000), cyber: money(50_000) }),
        endorsement('plain', 185_00, { spoilage: money(50_000) }),
      ],
    };
    return withCarriers([swapping], async () => {
      await save({ answers: { has_generator: true, rents_premises: true } });
      await visitor.put(at('fourth', '/endorsements/water')).expect(200);
      const [only] = await quotes();
      expect(only?.result).toMatchObject({
        worstOpen: { itemId: 'spoilage', restoreCents: 185_00 },
      });
    });
  });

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
  expect(items.map(({ finding }) => finding.itemId).toSorted()).toEqual(itemIds.toSorted());
});
