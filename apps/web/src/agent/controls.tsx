import { createContext, use } from 'react';
import type { ComponentProps, ReactNode, Ref } from 'react';

/**
 * True while an offer is out. The controls below are then off, unless one is given `disabled`
 * itself. Links and plain buttons, such as those that open a row, still work, because the agent may
 * have to look something up.
 */
export const Locked = createContext(false);

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

const variants = { default: undefined, primary: 'button-main', link: 'button-link' } as const;

type ButtonProps = Omit<ComponentProps<'button'>, 'type'> & {
  variant?: keyof typeof variants;
  size?: 'small';
  type?: 'button' | 'submit';
  /** Waits for an answer. It keeps the focus and ignores presses until then. */
  loading?: boolean;
};

export function Button({
  variant = 'default',
  size,
  type = 'button',
  loading = false,
  className,
  disabled,
  onClick,
  children,
  ...props
}: ButtonProps) {
  const isLocked = use(Locked);
  return (
    <button
      {...props}
      type={type === 'submit' ? 'submit' : 'button'}
      className={classes('button', variants[variant], size && `button-${size}`, className)}
      disabled={disabled ?? isLocked}
      aria-busy={loading || undefined}
      onClick={(event) => {
        // Also keeps a form from being sent twice.
        if (loading) event.preventDefault();
        else onClick?.(event);
      }}
    >
      {loading && <span className="spinner" aria-hidden />}
      {children}
    </button>
  );
}

export function TextField({ className, disabled, ...props }: ComponentProps<'input'>) {
  const isLocked = use(Locked);
  return (
    <input {...props} className={classes('field', className)} disabled={disabled ?? isLocked} />
  );
}

export function TextArea({ className, disabled, ...props }: ComponentProps<'textarea'>) {
  const isLocked = use(Locked);
  return (
    <textarea {...props} className={classes('field', className)} disabled={disabled ?? isLocked} />
  );
}

export interface Option<T> {
  value: T;
  label: ReactNode;
}

interface RadioGroupProps<T> {
  /** Unique on the page, so that each group is its own set of answers. */
  name: string;
  value: T | null | undefined;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  className?: string | undefined;
  ref?: Ref<HTMLDivElement>;
  'aria-labelledby'?: string | undefined;
  'aria-describedby'?: string | undefined;
}

/** Answers to choose from. The whole box of each one can be pressed. */
export function RadioGroup<T extends string | boolean>({
  name,
  value,
  options,
  onChange,
  className,
  ref,
  ...aria
}: RadioGroupProps<T>) {
  const isLocked = use(Locked);
  return (
    <div ref={ref} role="radiogroup" className={className} {...aria}>
      {options.map((option) => (
        <label key={String(option.value)}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            disabled={isLocked}
            onChange={() => {
              onChange(option.value);
            }}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}
