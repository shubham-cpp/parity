import type { Carrier } from './carrier.js';
import {
  derive,
  isAnswerTo,
  meets,
  type Answer,
  type Answers,
  type Condition,
  type Question,
} from './questions.js';
import { shared } from './shared-questions.js';

export interface Form {
  questions: FormQuestion[];
  /**
   * Answers to the questions being asked, plus the simpler answers worked out from them. Answers to
   * questions that no longer apply are left out, so they cannot affect a quote.
   */
  answers: Answers;
}

export interface FormQuestion {
  question: Question;
  /** Ids of the carriers that need this answer. */
  neededBy: string[];
}

type AnswerTo = (id: string) => Answer | undefined;

/** What a carrier may ask. `quote` declines owners for every carrier, so every carrier asks this. */
export const questionsOf = (carrier: Carrier): readonly { ask: Question; when?: Condition }[] => [
  { ask: shared.rents_premises },
  ...carrier.questions,
];

/**
 * Everything that must be true before a carrier asks a question: its own condition, and those of the
 * questions it follows. Empty when it always asks, undefined when it never does.
 */
function conditionsFor(carrier: Carrier, id: string): Condition[] | undefined {
  const entry = questionsOf(carrier).find(({ ask }) => ask.id === id);
  if (!entry?.when) return entry && [];
  const before = conditionsFor(carrier, entry.when.question);
  return before && [...before, entry.when];
}

const allMet = (conditions: Condition[], answerTo: AnswerTo) =>
  conditions.every((when) => meets(when, answerTo(when.question)));

/** The questions a carrier needs now. What another carrier asks can never bring one up. */
export const neededQuestions = (carrier: Carrier, answerTo: AnswerTo): Question[] =>
  questionsOf(carrier)
    .map(({ ask }) => ask)
    .filter(({ id }) => allMet(conditionsFor(carrier, id) ?? [], answerTo));

/** One form for all carriers: each question once, and only the ones that apply so far. */
export function merge(carriers: readonly Carrier[], given: Answers): Form {
  const questions = new Map(carriers.flatMap(questionsOf).map(({ ask }) => [ask.id, ask]));
  /** By the id of a simple question: the detailed one to ask instead. Filled in step 1. */
  const detailFor = new Map<string, Question>();

  const answerTo: AnswerTo = (id) => {
    const question = questions.get(id);
    const ask = detailFor.get(id) ?? question;
    const answer = ask && given[ask.id];
    if (!question || !ask || !isAnswerTo(ask, answer)) return undefined;
    return ask !== question && question.derivedFrom ? derive(question.derivedFrom, answer) : answer;
  };

  // Step 1: decide which simple questions to replace. One whose decision needs the answer to another
  // undecided one waits for a later round. Those that only wait for each other are not replaced.
  let undecided = [...questions.values()].filter(({ derivedFrom }) => derivedFrom);
  let before;
  do {
    before = undecided.length;
    undecided = undecided.filter((simple) => {
      const detail = questions.get(simple.derivedFrom?.question ?? '');
      if (!detail) return false;
      const reasonsToAsk = carriers
        .map((carrier) => conditionsFor(carrier, detail.id))
        .filter((conditions) => conditions !== undefined)
        // Asking "how much?" after a yes to "any?" is no reason to drop "any?".
        .filter((conditions) => !conditions.some(({ question }) => question === simple.id));
      const isWaiting = (conditions: Condition[]) =>
        conditions.some(({ question }) => undecided.some(({ id }) => id === question));
      if (reasonsToAsk.some((reason) => !isWaiting(reason) && allMet(reason, answerTo))) {
        detailFor.set(simple.id, detail);
        return false;
      }
      return reasonsToAsk.some(isWaiting);
    });
  } while (undecided.length < before);

  // Step 2: ask what each carrier needs.
  const asked = new Map<string, FormQuestion>();
  const answers: Record<string, Answer> = {};
  for (const carrier of carriers) {
    for (const question of neededQuestions(carrier, answerTo)) {
      const ask = detailFor.get(question.id) ?? question;
      const entry = asked.get(ask.id) ?? { question: ask, neededBy: [] };
      if (!entry.neededBy.includes(carrier.id)) entry.neededBy.push(carrier.id);
      asked.set(ask.id, entry);
      for (const { id } of [question, ask]) {
        const answer = answerTo(id);
        if (answer !== undefined) answers[id] = answer;
      }
    }
  }
  return { questions: [...asked.values()], answers };
}

/** The question on the form that answers this one: itself, or the detailed one asked instead. */
export function askedFor({ questions }: Form, question: Question): Question {
  const on = (id: string | undefined) => questions.find((each) => each.question.id === id);
  return (on(question.id) ?? on(question.derivedFrom?.question))?.question ?? question;
}
