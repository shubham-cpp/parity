import type { CarrierName, FormQuestion, SaveSubmission, SubmissionView } from '@parity/contracts';
import type { Answer } from './QuestionField';
import { listOf, plural } from './wording';

export const PREMIUM = 'current_premium';
/** Where the form asks what no carrier needs. Not an id that a chapter of the carriers can have. */
export const PREMIUM_CHAPTER = 'client-now';
export const premiumQuestion: FormQuestion = {
  id: PREMIUM,
  text: 'What does the client pay now for a year?',
  type: 'money',
  neededBy: [],
  hint: null,
  chapter: PREMIUM_CHAPTER,
  followUp: null,
};

export const EXAMPLE_NEWS = 'The example answers are filled in.';

export interface FormState {
  /** The newest reply: the questions to show, and the saved answers. */
  view: SubmissionView;
  /** The id of the chapter that is open. */
  chapter: string;
  /** New questions in chapters that the agent has not opened since. */
  unseen: ReadonlySet<string>;
  /** What changed in the questions, for screen readers. */
  news: string;
  /** Questions that went away and came back with the answer they had. */
  fromBefore: ReadonlySet<string>;
  /** Whether the view holds example answers that are not saved yet. */
  isExample: boolean;
  /** Says that the form changed without the agent, for example in another window. */
  isReloaded: boolean;
}

export const savedIn = (view: SubmissionView, id: string): Answer | undefined =>
  id === PREMIUM ? (view.currentPremiumCents ?? undefined) : view.answers[id];

export const questionOf = (view: SubmissionView, id: string) =>
  id === PREMIUM ? premiumQuestion : view.questions.find((question) => question.id === id);

/** Nobody pays nothing for a policy, so 0 is the same as no answer there. */
export const changeOf = (id: string, answer: Answer | null): SaveSubmission =>
  id === PREMIUM ? { currentPremiumCents: Number(answer) || null } : { answers: { [id]: answer } };

export const typedIn = ({ answers = {}, currentPremiumCents }: SaveSubmission) => [
  ...Object.entries(answers).map(([id, answer]) => ({ id, answer })),
  ...(currentPremiumCents === undefined ? [] : [{ id: PREMIUM, answer: currentPremiumCents }]),
];

/** The questions that came or went, because they can be far from the answer that caused it. */
export function replied(
  { view, chapter, unseen, fromBefore, isExample }: FormState,
  reply: SubmissionView,
) {
  const isNotIn = (other: SubmissionView) => (question: FormQuestion) =>
    !other.questions.some(({ id }) => id === question.id);
  const added = reply.questions.filter(isNotIn(view));
  const removed = view.questions.filter(isNotIn(reply));
  const back = added.filter(({ id }) => !isExample && id in view.answers && id in reply.answers);
  const elsewhere = added.filter((question) => question.chapter !== chapter);
  // The example also answers the questions that it brings up.
  const open = added.filter(({ id }) => !isExample || !(id in reply.answers));
  const news = [
    isExample && EXAMPLE_NEWS,
    ...[chapter, ...reply.chapters.map(({ id }) => id).filter((id) => id !== chapter)].map((id) => {
      const here = open.filter((question) => question.chapter === id);
      const { title } = reply.chapters.find((each) => each.id === id) ?? {};
      const where = id === chapter || !title ? '' : ` in “${title}”`;
      return (
        here.length > 0 &&
        `${plural(here.length, 'new question')}${where}: ${here.map(({ text }) => text).join(' ')}`
      );
    }),
    back.length > 0 &&
      `${plural(back.length, 'question')} still ${back.length === 1 ? 'has' : 'have'} your answer from before.`,
    removed.length > 0 && `${plural(removed.length, 'question')} no longer needed.`,
  ];
  return {
    view: reply,
    // Example answers fill everything in, so there is nothing to look for.
    unseen: new Set(
      reply.questions
        .filter((each) => unseen.has(each.id) || (!isExample && elsewhere.includes(each)))
        .map(({ id }) => id),
    ),
    news: news.filter(Boolean).join(' '),
    fromBefore: new Set([...fromBefore, ...back.map(({ id }) => id)]),
  };
}

/** Who has all answers, and who still waits for one of these. Nobody knows yet who will give a quote. */
export function stillNeededText(
  missing: readonly FormQuestion[],
  carriers: readonly CarrierName[],
): string {
  const isWaiting = ({ id }: CarrierName) => missing.some(({ neededBy }) => neededBy.includes(id));
  const namesOf = (some: readonly CarrierName[]) => listOf(some.map(({ name }) => name));
  const waiting = carriers.filter(isWaiting);
  const ready = carriers.filter((carrier) => !isWaiting(carrier));
  return [
    ready.length > 0 && `${namesOf(ready)} ${ready.length === 1 ? 'has' : 'have'} all answers.`,
    waiting.length > 0 &&
      `${namesOf(waiting)} cannot give a quote until every question is answered that ${waiting.length === 1 ? 'it asks' : 'they ask'}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function neededByText({ neededBy }: FormQuestion, carriers: readonly CarrierName[]): string {
  if (neededBy.length === carriers.length) return `Asked by all ${carriers.length} carriers`;
  const names = carriers.filter(({ id }) => neededBy.includes(id)).map(({ name }) => name);
  return `Asked by ${listOf(names)}`;
}
