import { use, useLayoutEffect, useRef } from 'react';
import type { ChangeEvent, ComponentProps } from 'react';

import { cursorIn, groupDigits } from './amounts';
import { Locked } from './controls';

interface Props extends Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'prefix'> {
  /** Stands before the number in the field, such as a dollar sign. */
  prefix?: string | undefined;
  /** Stands after it, such as its unit. */
  suffix?: string | undefined;
  value?: string | undefined;
  onChange?: ((text: string) => void) | undefined;
}

/** A number that gets its thousands separators while it is typed. */
export function AmountInput({ value = '', onChange, prefix, suffix, disabled, ...props }: Props) {
  const isLocked = use(Locked);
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
    // The box draws the edge, so that the prefix and the suffix are inside the field.
    <span className="field field-box amount">
      {prefix && <span aria-hidden>{prefix}</span>}
      <input
        autoComplete="off"
        maxLength={30}
        {...props}
        disabled={disabled ?? isLocked}
        value={value}
        onChange={change}
      />
      {suffix && <span aria-hidden>{suffix}</span>}
    </span>
  );
}
