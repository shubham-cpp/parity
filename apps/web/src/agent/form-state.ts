import type { CarrierName, FormQuestion, SaveSubmission, SubmissionView } from '@parity/contracts';
import type { Answer } from './QuestionField';
import { listOf, plural } from './wording';

export const PREMIUM = 'current_premium';
export const premiumQuestion: FormQuestion = {
  id: PREMIUM,
  text: 'What does the client pay now for a year?',
  type: 'money',
  neededBy: [],
  hint: null,
};

export interface FormState {
  /** The newest reply: the questions to show, and the saved answers. */
  view: SubmissionView;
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
export function replied({ view, fromBefore, isExample }: FormState, reply: SubmissionView) {
  const isNotIn = (other: SubmissionView) => (question: FormQuestion) =>
    !other.questions.some(({ id }) => id === question.id);
  const added = reply.questions.filter(isNotIn(view));
  const removed = view.questions.filter(isNotIn(reply));
  const back = added.filter(({ id }) => !isExample && id in view.answers && id in reply.answers);
  const news = [
    added.length > 0 &&
      `${plural(added.length, 'new question')}: ${added.map(({ text }) => text).join(' ')}`,
    back.length > 0 &&
      `${plural(back.length, 'question')} still ${back.length === 1 ? 'has' : 'have'} your answer from before.`,
    removed.length > 0 && `${plural(removed.length, 'question')} no longer needed.`,
  ];
  return {
    view: reply,
    news: news.filter(Boolean).join(' '),
    fromBefore: new Set([...fromBefore, ...back.map(({ id }) => id)]),
  };
}

export function neededByText({ neededBy }: FormQuestion, carriers: readonly CarrierName[]): string {
  if (neededBy.length === carriers.length) return `Asked by all ${carriers.length} carriers`;
  const names = carriers.filter(({ id }) => neededBy.includes(id)).map(({ name }) => name);
  return `Asked by ${listOf(names)}`;
}
