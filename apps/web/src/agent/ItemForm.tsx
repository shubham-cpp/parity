import { maxStated } from '@parity/contracts';
import { catalogue } from '@parity/coverage';
import type { CoverageItem, ItemId, Value } from '@parity/coverage';
import { Button, Form, Radio } from 'antd';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { AmountInput } from './AmountInput';
import { parseDollars, parseWhole } from './amounts';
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
  answer?: string;
  amount?: string;
}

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
  const [form] = Form.useForm<Fields>();
  const answer = Form.useWatch('answer', form);
  const answers = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (autoFocus) {
      answers.current?.querySelector<HTMLInputElement>('input:checked, input')?.focus();
    }
  }, [autoFocus]);
  const item: CoverageItem = catalogue[itemId];
  const unit = item.type === 'money' ? 'dollars' : item.type;

  return (
    <Form
      form={form}
      name={`${itemId}-form`} // makes the ids of the form and its fields unique
      layout="vertical"
      requiredMark={false}
      scrollToFirstError={{ focus: true }}
      initialValues={toFields(
        item,
        initial?.status === 'not_included' && !canBeAbsent ? null : initial,
      )}
      onKeyDown={({ key }) => {
        if (key === 'Escape' && !saving) onCancel?.();
      }}
      onFinish={(fields) => {
        onConfirm(toValue(item, fields));
      }}
    >
      <Form.Item
        name="answer"
        label={<span id={`${itemId}-question`}>{question}</span>}
        rules={[{ required: true, message: 'Choose an answer.' }]}
      >
        <Radio.Group
          ref={answers}
          aria-labelledby={`${itemId}-question`}
          className="answers"
          options={[
            ...statedOptions(item),
            ...(canBeAbsent ? [{ value: 'not_included', label: notIncludedLabel(itemId) }] : []),
            ...(unknownLabel ? [{ value: 'unknown', label: unknownLabel }] : []),
          ]}
        />
      </Form.Item>
      {answer === 'amount' && (
        <Form.Item
          name="amount"
          label={`Amount in ${unit}`}
          rules={[
            ({ getFieldValue }) => ({
              validator: (_, text: string | undefined) =>
                // This field is still there for a moment after another answer was chosen. Pressing
                // Enter in that moment must not ask for an amount.
                getFieldValue('answer') === 'amount' && parseAmount(item, text) === undefined
                  ? Promise.reject(new Error(amountRule(item)))
                  : Promise.resolve(),
            }),
          ]}
        >
          <AmountInput
            inputMode="numeric"
            prefix={item.type === 'money' ? '$' : undefined}
            suffix={item.type === 'money' ? undefined : unit}
          />
        </Form.Item>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <Button
          type={isMain ? 'primary' : 'default'}
          htmlType="submit"
          loading={saving}
          disabled={disabled}
        >
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="link" disabled={saving || disabled} onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
      </div>
    </Form>
  );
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
