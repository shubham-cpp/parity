import type { FormQuestion, SubmissionView } from '@parity/contracts';

import { PREMIUM_CHAPTER, premiumQuestion } from './form-state';

export interface Chapter {
  id: string;
  title: string;
  questions: Placed[];
}

export interface Placed {
  question: FormQuestion;
  /** Whether it stands under the question that brought it up. */
  isUnder: boolean;
}

/** The chapters with their questions, as the page shows them, and last what no carrier asks. */
export const chaptersOf = ({
  chapters,
  questions,
}: Pick<SubmissionView, 'chapters' | 'questions'>): Chapter[] => [
  ...chapters.map(({ id, title }) => ({
    id,
    title,
    questions: placed(questions.filter(({ chapter }) => chapter === id)),
  })),
  {
    id: PREMIUM_CHAPTER,
    title: 'What the client has now',
    questions: [{ question: premiumQuestion, isUnder: false }],
  },
];

/** Puts each follow-up under its cause. One whose cause is in another chapter stands by itself. */
function placed(questions: readonly FormQuestion[]): Placed[] {
  const left = new Set(questions);
  const take = (question: FormQuestion, isUnder: boolean): Placed[] => {
    if (!left.delete(question)) return [];
    const followUps = questions.filter(({ followUp }) => followUp?.question === question.id);
    return [{ question, isUnder }, ...followUps.flatMap((next) => take(next, true))];
  };
  const ids = new Set(questions.map(({ id }) => id));
  const first = questions.filter(({ followUp }) => !followUp || !ids.has(followUp.question));
  // Whatever is left follows only each other, and still has to be asked.
  return [...first, ...questions].flatMap((question) => take(question, false));
}
