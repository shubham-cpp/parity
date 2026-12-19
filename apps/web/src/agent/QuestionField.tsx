import type { FormQuestion } from '@parity/contracts';
import { labelOf } from '@parity/coverage';
import { Input, Radio } from 'antd';
import { useState, type ReactNode } from 'react';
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

interface Props {
  question: FormQuestion;
  entry: Entry;
  /** The stored answer, which stays while the text is not a valid one. */
  saved: Answer | undefined;
  /** Whether the question went away and came back with the answer it had. */
  isFromBefore: boolean;
  /** Who needs the answer, and other help. */
  children: ReactNode;
  /** Whether to say that the answer is missing. */
  isMissing: boolean;
  onChange: (entry: Entry) => void;
}

/** Shows any question by its type. It knows no question and no carrier by name. */
export function QuestionField(props: Props) {
  const { question, entry, saved, isFromBefore, children, isMissing, onChange } = props;
  const { id, text, type, hint } = question;
  const [isTyping, setIsTyping] = useState(false);
  const isEmpty = isBlank(entry);
  const isWrong = !isTyping && isInvalid(question, entry);
  const error = isWrong
    ? type === 'money'
      ? 'Enter an amount in dollars, such as 25,000.'
      : 'Enter a whole number. Use 0 for none.'
    : isEmpty && isMissing
      ? type === 'money' || type === 'count'
        ? 'Enter an answer. Use 0 for none.'
        : 'Choose an answer.'
      : undefined;
  const isText = type === 'money' || type === 'count';
  const described = `${id}-help${error ? ` ${id}-error` : ''}`;

  return (
    <div id={id} className="question">
      {isText ? (
        <label htmlFor={`${id}-input`} className="question-text">
          {text}
        </label>
      ) : (
        <p id={`${id}-label`} className="question-text">
          {text}
        </p>
      )}
      {isText ? (
        <Input
          id={`${id}-input`}
          className="amount"
          inputMode={type === 'money' ? 'decimal' : 'numeric'}
          autoComplete="off"
          prefix={type === 'money' ? '$' : undefined}
          value={String(entry ?? '')}
          status={error ? 'error' : ''}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          onChange={(event) => {
            setIsTyping(true);
            onChange(event.target.value);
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
            onChange(target.value as Entry);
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
      <div id={`${id}-help`} className="question-help">
        {isFromBefore && (
          <p>
            <strong>This is your answer from before. Check that it is still right.</strong>
          </p>
        )}
        {hint && (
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
