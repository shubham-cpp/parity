import type { Carrier } from './carrier.js';
import { questionsOf } from './merge.js';
import { isAnswerTo, type Question } from './questions.js';

/**
 * Checks definitions when they are loaded, so that a mistake in one stops the program from starting
 * instead of failing, or quietly changing, somebody's quote.
 */
export function register(carriers: readonly Carrier[]): readonly Carrier[] {
  const carrierIds = new Set<string>();
  const definitions = new Map<string, Question>();

  for (const carrier of carriers) {
    const check = (isRight: boolean, problem: string) => {
      if (!isRight) throw new Error(`${carrier.name}: ${problem}`);
    };
    check(!carrierIds.has(carrier.id), `the id "${carrier.id}" is already used`);
    carrierIds.add(carrier.id);

    const asked = new Map<string, Question>();
    const checkCondition = (when: Carrier['declines'][number]['when']) => {
      const question = asked.get(when.question);
      check(
        question !== undefined &&
          ('is' in when ? isAnswerTo(question, when.is) : isNumeric(question)),
        `a condition on "${when.question}" does not fit a question it asks before`,
      );
    };
    const checkAmount = (id: string) => {
      check(asked.get(id)?.type === 'money', `"${id}" is not a money question it asks`);
    };

    for (const { ask, when } of questionsOf(carrier)) {
      // Only questions above this one are in `asked` yet, so conditions can never form a circle.
      if (when) checkCondition(when);
      check(!asked.has(ask.id), `"${ask.id}" is asked twice`);
      const other = definitions.get(ask.id) ?? ask;
      check(
        JSON.stringify(other) === JSON.stringify(ask),
        `another carrier defines "${ask.id}" differently`,
      );
      asked.set(ask.id, ask);
      definitions.set(ask.id, ask);
    }
    for (const { when } of [...carrier.declines, ...carrier.rating.adjustments]) {
      checkCondition(when);
    }
    for (const { question } of carrier.rating.perThousand) checkAmount(question);
    for (const value of Object.values(carrier.cover)) {
      if (value.status === 'from_answer') checkAmount(value.question);
    }
  }

  for (const { id, derivedFrom } of definitions.values()) {
    const detail = definitions.get(derivedFrom?.question ?? '');
    if (detail && !isNumeric(detail)) throw new Error(`"${id}" needs a number from "${detail.id}"`);
  }
  return carriers;
}

const isNumeric = ({ type }: Question) => type === 'money' || type === 'count';
