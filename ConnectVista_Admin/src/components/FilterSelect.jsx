import { ChevronDown } from 'lucide-react';
import { fieldBase } from './ui/Input';
import { cx } from './ui';

/** Compact toolbar select. options: [{ value, label }] */
export default function FilterSelect({ label, value, onChange, options, className }) {
  return (
    <div className={cx('relative', className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cx(fieldBase, 'h-9 cursor-pointer appearance-none pr-8')}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={15} aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
    </div>
  );
}
