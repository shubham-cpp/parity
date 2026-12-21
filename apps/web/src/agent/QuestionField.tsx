import type { FormQuestion } from '@parity/contracts';
import { labelOf } from '@parity/coverage';
import { Button, Radio } from 'antd';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { AmountInput } from './AmountInput';
import { parseDollars, parseWhole } from './amounts';
import { describe } from './wording';

export type Answer = boolean | number | string;
/** What is in the field: the text as it was typed, or the chosen answer. */
export type Entry = boolean | string | undefined;

type Kind = Pick<FormQuestion, 'type'>;

export function toEntry({ type }: Kind, answer: Answer | undefined): Entry {
  if (typeof answer !== 'number') return answer;
  return (type === 'money' ? answer / 100 : answer).toLocaleString('en-US');
}

/** The answer to save, or undefined when there is none yet. Nine digits fit every real business. */
export function toAnswer({ type }: Kind, entry: Entry): Answer | undefined {
  if (typeof entry !== 'string' || type === 'yes_no' || type === 'choice') return entry;
  return type === 'money' ? parseDollars(entry, 9) : parseWhole(entry, 9);
}

export const isBlank = (entry: Entry) =>
  entry === undefined || (typeof entry === 'string' && entry.trim() === '');

/** Text that is not an answer, such as "35k". */
export const isInvalid = (question: Kind, entry: Entry) =>
  !isBlank(entry) && toAnswer(question, entry) === undefined;

/** An answer in words, also for one that is no longer asked. */
export function answerText(question: FormQuestion, answer: Answer | null | undefined): string {
  if (answer === null || answer === undefined) return 'no answer';
  if (typeof answer === 'boolean') return answer ? 'Yes' : 'No';
  if (question.type === 'choice') {
    return question.options.find(({ value }) => value === answer)?.label ?? String(answer);
  }
  return `${question.type === 'money' ? '$' : ''}${String(toEntry(question, answer))}`;
}

function errorOf(type: FormQuestion['type'], isWrong: boolean, isMissing: boolean) {
  if (isWrong) {
    return type === 'money'
      ? 'Enter an amount in dollars, such as 25,000.'
      : 'Enter a whole number. Use 0 for none.';
  }
  if (!isMissing) return undefined;
  return type === 'money' || type === 'count'
    ? 'Enter an answer. Use 0 for none.'
    : 'Choose an answer.';
}

interface Props {
  question: FormQuestion;
  entry: Entry;
  /** The stored answer, which stays while the text is not a valid one. */
  saved: Answer | undefined;
  /** Whether the question went away and came back with the answer it had. */
  isFromBefore: boolean;
  /** The same amount from the policy, which the agent may take over. */
  policyAmount?: number | undefined;
  /** Whether it stands under the question that brought it up. */
  isUnder?: boolean;
  /** Whether the carrier that the agent looks at asks this. */
  isMarked?: boolean;
  /** Who needs the answer, and other help. */
  children: ReactNode;
  /** Whether to say that the answer is missing. */
  isMissing: boolean;
  onChange: (entry: Entry) => void;
}

/** Shows any question by its type. It knows no question and no carrier by name. */
export function QuestionField(props: Props) {
  const { question, entry, saved, isFromBefore, children, isMissing, onChange } = props;
  const { policyAmount, isUnder = false, isMarked = false } = props;
  const { id, text, type, hint, followUp } = question;
  const field = useRef<HTMLDivElement>(null);
  const [isTyping, setIsTyping] = useState(false);
  const isEmpty = isBlank(entry);
  const isWrong = !isTyping && isInvalid(question, entry);
  const error = errorOf(type, isWrong, isEmpty && isMissing);
  const isText = type === 'money' || type === 'count';
  const described = `${followUp ? `${id}-because ` : ''}${id}-help${error ? ` ${id}-error` : ''}`;

  const canTakeOver =
    policyAmount !== undefined &&
    toAnswer(question, entry) !== policyAmount &&
    // An amount that the field would refuse is only shown.
    toAnswer(question, toEntry(question, policyAmount)) === policyAmount;

  return (
    <div
      ref={field}
      id={id}
      className={`question${isUnder ? ' question-under' : ''}${isMarked ? ' question-marked' : ''}`}
    >
      {followUp && (
        <p id={`${id}-because`} className="question-because meta">
          {followUp.because}
        </p>
      )}
      {isText ? (
        <label htmlFor={`${id}-input`} className="question-text">
          {text}
        </label>
      ) : (
        <p id={`${id}-label`} className="question-text">
          {text}
        </p>
      )}
      <div className="question-answer">
        {isText ? (
          <AmountInput
            id={`${id}-input`}
            inputMode={type === 'money' ? 'decimal' : 'numeric'}
            prefix={type === 'money' ? '$' : undefined}
            value={String(entry ?? '')}
            status={error ? 'error' : ''}
            aria-invalid={error ? true : undefined}
            aria-describedby={described}
            onChange={(typed) => {
              setIsTyping(true);
              onChange(typed);
            }}
            onBlur={() => {
              setIsTyping(false);
              const answer = toAnswer(question, entry);
              const tidy = toEntry(question, answer);
              if (answer !== undefined && tidy !== entry) onChange(tidy);
            }}
          />
        ) : (
          <Radio.Group
            aria-labelledby={`${id}-label`}
            aria-describedby={described}
            className={type === 'choice' ? 'choices' : 'yes-no'}
            value={entry ?? null}
            options={
              type === 'choice'
                ? question.options
                : [
                    { value: true, label: 'Yes' },
                    { value: false, label: 'No' },
                  ]
            }
            onChange={({ target }) => {
              // The options are the choices' texts, or yes and no.
              const chosen: unknown = target.value;
              if (typeof chosen === 'string' || typeof chosen === 'boolean') onChange(chosen);
            }}
          />
        )}
        {error && (
          <p id={`${id}-error`} className="field-error">
            {error}
            {isWrong && saved !== undefined && (
              <> Until then, the saved answer is still {answerText(question, saved)}.</>
            )}
          </p>
        )}
        {canTakeOver && (
          <Button
            className="question-same"
            onClick={() => {
              setIsTyping(false);
              onChange(toEntry(question, policyAmount));
              field.current?.querySelector('input')?.focus(); // the button goes away
            }}
          >
            Same as the policy: {answerText(question, policyAmount)}
          </Button>
        )}
      </div>
      <div id={`${id}-help`} className="question-help meta">
        {isFromBefore && (
          <p>
            <strong>This is your answer from before. Check that it is still right.</strong>
          </p>
        )}
        {hint && !canTakeOver && (
          <p>
            {labelOf(hint.itemId)} on the current policy:{' '}
            <strong>{describe(hint.itemId, hint.value)}</strong>
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
