import { maxStated } from '@parity/contracts/limits';
import { catalogue } from '@parity/coverage';
import type { CoverageItem, ItemId, Value } from '@parity/coverage';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';

import { AmountInput } from './AmountInput';
import { parseDollars, parseWhole } from './amounts';
import { Button, RadioGroup } from './controls';
import { notIncludedLabel } from './wording';

interface Props {
  itemId: ItemId;
  initial: Value | null;
  /** False for a term whose coverage is there: it then has a value, even if nobody knows it. */
  canBeAbsent: boolean;
  /** Whether the agent just asked for this form. */
  autoFocus: boolean;
  saving: boolean;
  disabled?: boolean;
  error: string | undefined;
  question?: ReactNode;
  /** The answer for a value that cannot be found. Null when there has to be a value. */
  unknownLabel?: string | null;
  submitLabel?: ReactNode;
  /** Whether its button stands out. On a page with many forms only one does. */
  isMain?: boolean;
  cancelLabel?: ReactNode;
  onConfirm: (value: Value) => void;
  /** Closes the form without a change. Without it, the form has no such button. */
  onCancel?: (() => void) | undefined;
}

interface Fields {
  /** `amount`, one of the item's choices, or a status without a value. */
  answer?: string | undefined;
  amount?: string | undefined;
}

type Problems = { [Field in keyof Fields]?: string | undefined };

export function ItemForm({
  itemId,
  initial,
  canBeAbsent,
  autoFocus,
  saving,
  disabled = false,
  error,
  question = 'What does the policy say?',
  unknownLabel = 'I cannot tell from this policy',
  submitLabel = 'Confirm',
  isMain = true,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: Props) {
  const item: CoverageItem = catalogue[itemId];
  const unit = item.type === 'money' ? 'dollars' : item.type;
  const [fields, setFields] = useState(() =>
    toFields(item, initial?.status === 'not_included' && !canBeAbsent ? null : initial),
  );
  const [problems, setProblems] = useState<Problems>({});
  const answers = useRef<HTMLDivElement>(null);
  const amountField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) {
      answers.current?.querySelector<HTMLInputElement>('input:checked, input')?.focus();
    }
  }, [autoFocus]);
  const id = (name: string) => `${itemId}-${name}`;

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = problemsOf(item, fields);
    setProblems(found);
    if (found.answer) answers.current?.querySelector('input')?.focus();
    else if (found.amount) amountField.current?.focus();
    else onConfirm(toValue(item, fields));
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      onKeyDown={({ key }) => {
        if (key === 'Escape' && !saving) onCancel?.();
      }}
    >
      <div className="form-field">
        <p id={id('question')}>{question}</p>
        <RadioGroup
          ref={answers}
          name={id('answer')}
          aria-labelledby={id('question')}
          aria-describedby={problems.answer ? id('answer-error') : undefined}
          className="answers"
          value={fields.answer}
          options={[
            ...statedOptions(item),
            ...(canBeAbsent ? [{ value: 'not_included', label: notIncludedLabel(itemId) }] : []),
            ...(unknownLabel ? [{ value: 'unknown', label: unknownLabel }] : []),
          ]}
          onChange={(answer) => {
            setFields((now) => ({ ...now, answer }));
            setProblems((now) => ({ ...now, answer: undefined }));
          }}
        />
        {problems.answer && (
          <p id={id('answer-error')} className="field-error" role="alert">
            {problems.answer}
          </p>
        )}
      </div>
      {fields.answer === 'amount' && (
        <div className="form-field">
          <label htmlFor={id('amount')}>Amount in {unit}</label>
          <AmountInput
            ref={amountField}
            id={id('amount')}
            inputMode="numeric"
            prefix={item.type === 'money' ? '$' : undefined}
            suffix={item.type === 'money' ? undefined : unit}
            value={fields.amount}
            aria-invalid={problems.amount ? true : undefined}
            aria-describedby={problems.amount ? id('amount-error') : undefined}
            onChange={(amount) => {
              setFields((now) => ({ ...now, amount }));
              // Checked as it is typed, so that the message goes as soon as the amount is right.
              setProblems((now) => ({
                ...now,
                amount: problemsOf(item, { answer: 'amount', amount }).amount,
              }));
            }}
          />
          {problems.amount && (
            <p id={id('amount-error')} className="field-error" role="alert">
              {problems.amount}
            </p>
          )}
        </div>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <Button
          variant={isMain ? 'primary' : 'default'}
          type="submit"
          loading={saving}
          disabled={disabled}
        >
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="link" disabled={saving || disabled} onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
      </div>
    </form>
  );
}

function problemsOf(item: CoverageItem, { answer, amount }: Fields): Problems {
  if (!answer) return { answer: 'Choose an answer.' };
  if (answer === 'amount' && parseAmount(item, amount) === undefined) {
    return { amount: amountRule(item) };
  }
  return {};
}

function statedOptions(item: CoverageItem) {
  if (item.type === 'choice') return item.worstToBest;
  if (item.type === 'included') return [{ value: 'included', label: 'Covered' }];
  return [{ value: 'amount', label: 'It states an amount' }];
}

function toFields(item: CoverageItem, value: Value | null): Fields {
  if (!value) return {};
  if (value.status !== 'stated') return { answer: value.status };
  if (item.type === 'choice') return { answer: String(value.value) };
  if (item.type === 'included') return { answer: 'included' };
  const amount = Number(value.value) / (item.type === 'money' ? 100 : 1);
  return { answer: 'amount', amount: amount.toLocaleString('en-US') };
}

function toValue(item: CoverageItem, { answer, amount }: Fields): Value {
  if (answer === 'not_included' || answer === 'unknown') return { status: answer };
  if (answer === 'included') return { status: 'stated', value: true };
  const value = answer === 'amount' ? parseAmount(item, amount) : answer;
  // SAFETY: the form offers only the item's own choices and checks the amount. The API checks that
  // the value fits the item.
  return { status: 'stated', value } as Value;
}

/**
 * In the item's own unit, so cents for money. Undefined when it is not a valid amount. Policies and
 * carriers state limits and deductibles in whole dollars, so cents are a typing mistake.
 */
function parseAmount(item: CoverageItem, text = ''): number | undefined {
  const amount = item.type === 'money' ? parseDollars(text, 10) : parseWhole(text, 4);
  if (amount === undefined || amount > maxOf(item)) return undefined;
  if (item.type === 'money' && amount % 100 !== 0) return undefined;
  return amount === 0 && !allowsZero(item) ? undefined : amount;
}

const maxOf = ({ type }: CoverageItem) =>
  type === 'choice' || type === 'included' ? 0 : maxStated[type];

/** Nothing to pay or to wait for is a real value. A limit of nothing is "Not covered". */
const allowsZero = (item: CoverageItem) => 'better' in item && item.better === 'lower';

function amountRule(item: CoverageItem): string {
  const kind =
    item.type === 'money'
      ? 'whole dollars, such as 25,000, up to 1 billion'
      : `a whole number, up to ${maxOf(item).toLocaleString('en-US')}`;
  return allowsZero(item)
    ? `Enter ${kind}. Use 0 if there is none.`
    : `Enter ${kind}. It must be more than 0.`;
}
