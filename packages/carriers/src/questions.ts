import type { ItemId } from '@parity/coverage';

/** Yes or no, a whole number, integer cents, or the value of a choice. */
export type Answer = boolean | number | string;
export type Answers = Readonly<Record<string, Answer | undefined>>;

/** The parts of the form, in the order the agent goes through them. */
export const chapters = [
  { id: 'business', title: 'The business' },
  { id: 'property', title: 'Property' },
  { id: 'food', title: 'Food and kitchen' },
  { id: 'people', title: 'People and driving' },
] as const;
export type ChapterId = (typeof chapters)[number]['id'];

export type Question = {
  /** Carriers that need the same fact use the same id, so it is asked once. */
  id: string;
  /** As the agent reads it. */
  text: string;
  /** As the client reads it in an offer, next to the answer that they confirm. */
  clientText: string;
  /** The part of the form it belongs to. */
  chapter: ChapterId;
  /** Set when a more detailed question already answers this one. */
  derivedFrom?: Derivation;
  /** The policy item whose value helps to answer this. Only a hint, never an answer. */
  hintFrom?: Hint;
} & (
  | { type: 'yes_no' | 'money' | 'count' }
  | { type: 'choice'; options: readonly { value: string; label: string }[] }
);

interface Hint {
  item: ItemId;
  /** Whether both are the same amount, so that the agent may take the policy's over. */
  isSameAmount: boolean;
}

interface Derivation {
  /** The id of the more detailed question. Its answer is a number. */
  question: string;
  /** Ascending. The last band whose `from` is not above the detailed answer gives this answer. */
  bands: readonly { from: number; answer: Answer }[];
}

export type Condition =
  | { question: string; is: Answer }
  | { question: string; isOneOf: readonly Answer[] }
  | { question: string; atLeast: number }
  | { question: string; below: number };

/** A missing answer never meets a condition. */
export function meets(condition: Condition, answer: Answer | undefined): boolean {
  if ('is' in condition) return answer === condition.is;
  if ('isOneOf' in condition) return answer !== undefined && condition.isOneOf.includes(answer);
  if (typeof answer !== 'number') return false;
  return 'atLeast' in condition ? answer >= condition.atLeast : answer < condition.below;
}

export function isAnswerTo(question: Question, answer: Answer | undefined): answer is Answer {
  switch (question.type) {
    case 'yes_no':
      return typeof answer === 'boolean';
    case 'money':
    case 'count':
      return typeof answer === 'number' && Number.isSafeInteger(answer) && answer >= 0;
    case 'choice':
      return question.options.some(({ value }) => value === answer);
  }
}

/** The simpler answer, worked out from the detailed one. */
export function derive({ bands }: Derivation, detail: Answer | undefined): Answer | undefined {
  if (typeof detail !== 'number') return undefined;
  return bands.findLast(({ from }) => detail >= from)?.answer;
}
