import { catalogue, compareItem, itemIds } from '@parity/coverage';
import type { CoverageItem, Policy } from '@parity/coverage';

import type { Carrier } from './carrier.js';
import { questionsOf } from './merge.js';
import { chapters, isAnswerTo } from './questions.js';
import type { Answer, Condition, Question } from './questions.js';
import { coverFor } from './quote.js';

/** Ids are used in addresses, and as names of database fields, where a dot has a meaning. */
const plainId = /^[a-z][a-z0-9_]{0,63}$/;

/**
 * Checks definitions when they are loaded, so that a mistake in one stops the program from starting
 * instead of failing, or quietly changing, somebody's quote.
 */
export function register(carriers: readonly Carrier[]): readonly Carrier[] {
  const definitions = new Map<string, Question>();
  for (const [index, carrier] of carriers.entries()) {
    const check: Check = (isRight, problem) => {
      if (!isRight) throw new Error(`${carrier.name}: ${problem}`);
    };
    const isUsed = carriers.slice(0, index).some(({ id }) => id === carrier.id);
    check(plainId.test(carrier.id), `the id "${carrier.id}" must be like "northgale"`);
    check(!isUsed, `the id "${carrier.id}" is already used`);
    const asked = checkQuestions(carrier, definitions, check);
    checkRating(carrier, asked, check);
    checkCover(carrier, asked, check);
  }
  for (const { id, derivedFrom } of definitions.values()) {
    const detail = definitions.get(derivedFrom?.question ?? '');
    if (detail && (!isNumeric(detail) || detail.derivedFrom)) {
      throw new Error(`"${id}" needs a number from "${detail.id}", given directly`);
    }
  }
  return carriers;
}

type Check = (isRight: boolean, problem: string) => void;
type Asked = ReadonlyMap<string, Question>;

const isNumeric = ({ type }: Question) => type === 'money' || type === 'count';
const isAmount = (value: number) => Number.isSafeInteger(value) && value >= 0;

/** Returns the questions by id. Adds them to `definitions`, which all carriers share. */
function checkQuestions(carrier: Carrier, definitions: Map<string, Question>, check: Check): Asked {
  const asked = new Map<string, Question>();
  for (const { ask, when, because } of questionsOf(carrier)) {
    const { id, derivedFrom, hintFrom } = ask;
    check(plainId.test(id), `the question id "${id}" must be like "annual_sales"`);
    // Only questions above this one are in `asked` yet, so conditions can never form a circle.
    if (when) {
      checkCondition(when, asked, check);
      check(because.trim() !== '', `"${id}" does not say why it is asked`);
    }
    check(
      chapters.some((chapter) => chapter.id === ask.chapter),
      `"${id}" is in no part of the form`,
    );
    check(
      !hintFrom?.isSameAmount ||
        (ask.type === 'money' && catalogue[hintFrom.item].type === 'money'),
      `"${id}" is not the same amount as "${hintFrom?.item ?? ''}"`,
    );
    check(!asked.has(id), `"${id}" is asked twice`);
    check(
      JSON.stringify(definitions.get(id) ?? ask) === JSON.stringify(ask),
      `another carrier defines "${id}" differently`,
    );
    const bands = derivedFrom?.bands ?? [{ from: 0 }];
    check(
      bands[0]?.from === 0 &&
        bands.every(({ from }, i) => isAmount(from) && from > (bands[i - 1]?.from ?? -1)) &&
        (derivedFrom?.bands ?? []).every(({ answer }) => isAnswerTo(ask, answer)),
      `the bands of "${id}" must start at 0, go up, and give answers that fit`,
    );
    asked.set(id, ask);
    definitions.set(id, ask);
  }
  return asked;
}

/** The answers that a condition names. */
function valuesOf(when: Condition): readonly Answer[] {
  if ('atLeast' in when) return [when.atLeast];
  if ('below' in when) return [when.below];
  if ('is' in when) return [when.is];
  return when.isOneOf;
}

function checkCondition(when: Condition, asked: Asked, check: Check) {
  const question = asked.get(when.question);
  const compares = 'atLeast' in when || 'below' in when;
  const values = valuesOf(when);
  check(
    question !== undefined &&
      values.length > 0 &&
      values.every((value) => isAnswerTo(question, value)) &&
      (!compares || isNumeric(question)),
    `a condition on "${when.question}" does not fit a question it asks before`,
  );
}

function checkRating({ declines, endorsements, rating }: Carrier, asked: Asked, check: Check) {
  const amounts = [
    ['the base premium', rating.baseCents],
    ['the minimum premium', rating.minimumCents],
    ...rating.perThousand.map(({ label, cents }) => [`the rate "${label}"`, cents] as const),
    ...endorsements.map(({ id, priceCents }) => [`the price of "${id}"`, priceCents] as const),
  ] as const;
  for (const [name, cents] of amounts) check(isAmount(cents), `${name} must be whole cents`);
  for (const { question } of rating.perThousand) checkMoney(question, asked, check);
  for (const { label, percent } of rating.adjustments) {
    check(Number.isFinite(percent), `the adjustment "${label}" must be a number`);
  }
  for (const { when } of [...declines, ...rating.adjustments]) checkCondition(when, asked, check);
}

function checkMoney(id: string, asked: Asked, check: Check) {
  check(asked.get(id)?.type === 'money', `"${id}" is not a money question it asks`);
}

function checkCover(carrier: Carrier, asked: Asked, check: Check) {
  for (const value of Object.values(carrier.cover)) {
    if (value.status === 'from_answer') checkMoney(value.question, asked, check);
  }
  const ids = carrier.endorsements.map(({ id }) => id);
  for (const id of ids) {
    check(plainId.test(id), `the endorsement id "${id}" must be like "spoilage_25k"`);
    check(ids.indexOf(id) === ids.lastIndexOf(id), `two endorsements have the id "${id}"`);
  }

  // As if every money question were answered, so that cover the client chooses is there.
  const answers = Object.fromEntries([...asked.keys()].map((id) => [id, 1]));
  checkPolicy(coverFor(carrier, answers, []), '', check);
  for (const endorsement of carrier.endorsements) {
    checkPolicy(coverFor(carrier, answers, [endorsement]), `with "${endorsement.id}", `, check);
  }
}

/** A value that is unclear even next to itself would block binding for ever. */
function checkPolicy(cover: Policy, where: string, check: Check) {
  for (const id of itemIds) {
    const value = cover[id];
    if (value.status === 'unknown') continue; // the agent can supply it
    const item: CoverageItem = catalogue[id];
    const isLimit = item.type === 'months' || (item.type === 'money' && item.better === 'higher');
    const isZero = value.status === 'stated' && value.value === 0;
    check(!(isLimit && isZero), `${where}"${id}" states a limit of 0`);
    check(
      compareItem(id, cover, cover).result !== 'unclear',
      value.status === 'not_included'
        ? `${where}"${id}" is not included, but a cover it belongs to may be`
        : `${where}"${id}" states a value that cannot be read`,
    );
  }
}
