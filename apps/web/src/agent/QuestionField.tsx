import type { FormQuestion } from '@parity/contracts';
import { catalogue } from '@parity/coverage';
import { Input, Radio } from 'antd';
import { useState, type ReactNode } from 'react';
import { parseDollars, parseWhole } from './amounts';
import { describe } from './wording';

type Answer = boolean | number | string;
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

interface Props {
  question: FormQuestion;
  entry: Entry;
  /** Who needs the answer, and other help. */
  children: ReactNode;
  /** Whether to say that the answer is missing. */
  isMissing: boolean;
  onChange: (entry: Entry) => void;
}

/** Shows any question by its type. It knows no question and no carrier by name. */
export function QuestionField({ question, entry, children, isMissing, onChange }: Props) {
  const { id, text, type, hint } = question;
  const [isTyping, setIsTyping] = useState(false);
  const isEmpty = entry === undefined || (typeof entry === 'string' && entry.trim() === '');
  const isWrong = !isEmpty && !isTyping && toAnswer(question, entry) === undefined;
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
        </p>
      )}
      <div id={`${id}-help`} className="question-help">
        {hint && (
          <p>
            {catalogue[hint.itemId].label} on the current policy:{' '}
            <strong>{describe(hint.itemId, hint.value)}</strong>
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
