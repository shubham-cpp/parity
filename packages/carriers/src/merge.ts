import type { Carrier } from './carrier.js';
import {
  derive,
  isAnswerTo,
  meets,
  type Answer,
  type Answers,
  type Question,
} from './questions.js';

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

/** One form for all carriers: each question once, and only the ones that apply so far. */
export function merge(carriers: readonly Carrier[], given: Answers): Form {
  // An answer can make another question apply, so repeat until nothing changes. Each pass settles at
  // least one more question, so a form that needs more passes than questions has circular conditions.
  const passes = 2 + carriers.flatMap(({ questions }) => questions).length;
  let answers: Answers = {};
  for (let pass = 0; pass < passes; pass++) {
    const questions = questionsFor(carriers, answers);
    const next = answersFor(carriers, questions, given);
    if (isSame(answers, next)) return { questions, answers };
    answers = next;
  }
  throw new Error('These carriers have questions whose conditions depend on each other');
}

/** The questions one carrier needs, given the answers so far. */
export function relevantQuestions(carrier: Carrier, answers: Answers): Question[] {
  return carrier.questions
    .filter(({ when }) => !when || meets(when, answers))
    .map(({ ask }) => ask);
}

function questionsFor(carriers: readonly Carrier[], answers: Answers): FormQuestion[] {
  const needs = carriers.flatMap((carrier) =>
    relevantQuestions(carrier, answers).map((question) => ({ question, carrierId: carrier.id })),
  );
  const needed = new Map<string, Question>();
  for (const { question } of needs) {
    const other = needed.get(question.id);
    if (other && JSON.stringify(other) !== JSON.stringify(question)) {
      throw new Error(`Two carriers define the question "${question.id}" differently`);
    }
    needed.set(question.id, question);
  }

  const asked = new Map<string, FormQuestion>();
  for (const { question, carrierId } of needs) {
    // If another carrier needs the detailed version, ask that one instead.
    const ask = needed.get(question.derivedFrom?.question ?? '') ?? question;
    const entry = asked.get(ask.id) ?? { question: ask, neededBy: [] };
    if (!entry.neededBy.includes(carrierId)) entry.neededBy.push(carrierId);
    asked.set(ask.id, entry);
  }
  return [...asked.values()];
}

function answersFor(
  carriers: readonly Carrier[],
  questions: readonly FormQuestion[],
  given: Answers,
): Answers {
  const answers: Record<string, Answer> = {};
  for (const { question } of questions) {
    const answer = given[question.id];
    if (isAnswerTo(question, answer)) answers[question.id] = answer;
  }
  const asked = new Set(questions.map(({ question }) => question.id));
  for (const { ask } of carriers.flatMap((carrier) => carrier.questions)) {
    if (asked.has(ask.id) || !ask.derivedFrom) continue;
    const answer = derive(ask.derivedFrom, answers);
    if (answer !== undefined) answers[ask.id] = answer;
  }
  return answers;
}

const isSame = (a: Answers, b: Answers) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([id, answer]) => b[id] === answer);
