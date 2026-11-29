import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from './cx';
import { Field, fieldBase } from './Input';

/**
 * Select (native <select>, styled)
 * @prop label, hint, error, required
 * children: <option> elements. All native props forwarded.
 */
export default function Select({ label, hint, error, required, className, wrapperClassName, id: idProp, children, ...rest }) {
  const auto = useId();
  const id = idProp || auto;
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required} className={wrapperClassName}>
      <div className="relative">
        <select
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          className={cx(fieldBase, 'h-11 appearance-none pr-10 cursor-pointer', error && 'border-danger', className)}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown size={18} aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" />
      </div>
    </Field>
  );
}
