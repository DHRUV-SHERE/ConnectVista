import { useId } from 'react';
import { cx } from './cx';

export const fieldBase =
  'w-full bg-surface text-ink border border-line-strong rounded-control px-3 text-sm ' +
  'placeholder:text-ink-3 transition-[border-color,box-shadow] duration-150 ' +
  'hover:border-ink-3 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20 ' +
  'disabled:bg-surface-2 disabled:text-ink-3 disabled:cursor-not-allowed';

/** Shared label / hint / error wrapper */
export function Field({ id, label, hint, error, required, children, className }) {
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
          {required && <span className="text-danger ml-0.5" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-sm text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-3">{hint}</p>
      ) : null}
    </div>
  );
}

/** Input - label, hint, error, iconLeft, iconRight; native props forwarded. */
export default function Input({
  label, hint, error, required, iconLeft, iconRight, className, wrapperClassName, id: idProp, ...rest
}) {
  const auto = useId();
  const id = idProp || auto;
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      <div className="relative">
        {iconLeft && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-3">{iconLeft}</span>}
        <input
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          className={cx(fieldBase, 'h-9', iconLeft && 'pl-9', iconRight && 'pr-10', error && 'border-danger focus:border-danger focus:ring-danger/20', className)}
          {...rest}
        />
        {iconRight && <span className="absolute inset-y-0 right-1 flex items-center text-ink-3">{iconRight}</span>}
      </div>
    </Field>
  );
}

/** Textarea - same props as Input minus icons. */
export function Textarea({ label, hint, error, required, className, wrapperClassName, id: idProp, rows = 4, ...rest }) {
  const auto = useId();
  const id = idProp || auto;
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      <textarea
        id={id}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
        className={cx(fieldBase, 'py-2 resize-y min-h-20', error && 'border-danger focus:border-danger focus:ring-danger/20', className)}
        {...rest}
      />
    </Field>
  );
}
