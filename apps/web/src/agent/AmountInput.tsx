import { Input } from 'antd';
import type { InputProps } from 'antd';
import { useLayoutEffect, useRef } from 'react';
import type { ChangeEvent } from 'react';

import { cursorIn, groupDigits } from './amounts';

interface Props extends Omit<InputProps, 'value' | 'onChange'> {
  value?: string;
  onChange?: (text: string) => void;
}

/** A number that gets its thousands separators while it is typed. */
export function AmountInput({ value = '', onChange, ...props }: Props) {
  const cursor = useRef<{ input: HTMLInputElement; at: number }>(null);

  // React puts the cursor at the end when the text differs from what was typed.
  useLayoutEffect(() => {
    if (!cursor.current) return;
    const { input, at } = cursor.current;
    cursor.current = null;
    input.setSelectionRange(at, at);
  });

  function change({ target: input, nativeEvent }: ChangeEvent<HTMLInputElement>) {
    const text = input.value;
    const grouped = groupDigits(text);
    if (grouped !== text) {
      const before = text.slice(0, input.selectionStart ?? text.length);
      const isForward =
        'inputType' in nativeEvent && nativeEvent.inputType === 'deleteContentForward';
      cursor.current = {
        input,
        at: cursorIn(grouped, before, isForward),
      };
    }
    onChange?.(grouped);
  }

  return (
    <Input
      className="amount"
      autoComplete="off"
      maxLength={30}
      {...props}
      value={value}
      onChange={change}
    />
  );
}
