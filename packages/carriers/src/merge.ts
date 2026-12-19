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
 * The questions one carrier needs now. A follow-up counts only when this carrier also needs the
 * question it follows, so what another carrier asks can never bring it up.
 */
export function neededQuestions(carrier: Carrier, answerTo: AnswerTo): Question[] {
  const questions = questionsOf(carrier);
  const isNeeded = (id: string): boolean => {
    const entry = questions.find(({ ask }) => ask.id === id);
    if (!entry?.when) return entry !== undefined;
    return isNeeded(entry.when.question) && meets(entry.when, answerTo(entry.when.question));
  };
  return questions.map(({ ask }) => ask).filter(({ id }) => isNeeded(id));
}

/** One form for all carriers: each question once, and only the ones that apply so far. */
export function merge(carriers: readonly Carrier[], given: Answers): Form {
  const all = carriers.flatMap(questionsOf);
  const find = (id: string | undefined) => all.find(({ ask }) => ask.id === id)?.ask;

  /** The more detailed question to ask instead of this one, if a carrier needs it now. */
  const detailOf = (question: Question): Question | undefined => {
    const detail = find(question.derivedFrom?.question);
    // "How much stock?" cannot replace "Any stock?" when it is only asked after a yes to that.
    if (!detail || dependsOn(detail.id, question.id)) return undefined;
    const isNeeded = carriers.some((carrier) =>
      neededQuestions(carrier, answerTo).some(({ id }) => id === detail.id),
    );
    return isNeeded ? detail : undefined;
  };

  /** Whether answering `id` can involve `target`. */
  const dependsOn = (id: string, target: string): boolean => {
    const reached = new Set([id]);
    // A set also visits what is added during the loop.
    for (const next of reached) {
      for (const { ask, when } of all) {
        if (ask.id !== next) continue;
        if (when) reached.add(when.question);
        if (ask.derivedFrom) reached.add(ask.derivedFrom.question);
      }
    }
    return reached.has(target);
  };

  const answerTo: AnswerTo = (id) => {
    const question = find(id);
    if (!question) return undefined;
    if (question.derivedFrom && detailOf(question)) {
      return derive(question.derivedFrom, answerTo(question.derivedFrom.question));
    }
    return isAnswerTo(question, given[id]) ? given[id] : undefined;
  };

  const asked = new Map<string, FormQuestion>();
  const answers: Record<string, Answer> = {};
  for (const carrier of carriers) {
    for (const question of neededQuestions(carrier, answerTo)) {
      const ask = detailOf(question) ?? question;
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
