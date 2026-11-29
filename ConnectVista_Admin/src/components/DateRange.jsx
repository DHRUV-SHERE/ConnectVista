import { X } from 'lucide-react';
import { fieldBase } from './ui/Input';
import { cx } from './ui';

/** Compact from/to date filter. value = { from, to } (yyyy-mm-dd). */
export default function DateRange({ value, onChange, className, label = 'Date range' }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const active = value.from || value.to;
  return (
    <fieldset className={cx('m-0 flex min-w-0 items-center gap-1.5 border-0 p-0', className)}>
      <legend className="sr-only">{label}</legend>
      <input
        type="date"
        aria-label={`${label}: from`}
        value={value.from}
        max={value.to || undefined}
        onChange={(e) => set({ from: e.target.value })}
        className={cx(fieldBase, 'h-9 w-[8.75rem] px-2')}
      />
      <span className="text-ink-3" aria-hidden="true">to</span>
      <input
        type="date"
        aria-label={`${label}: to`}
        value={value.to}
        min={value.from || undefined}
        onChange={(e) => set({ to: e.target.value })}
        className={cx(fieldBase, 'h-9 w-[8.75rem] px-2')}
      />
      {active && (
        <button type="button" onClick={() => onChange({ from: '', to: '' })} aria-label="Clear date range"
          className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink">
          <X size={14} />
        </button>
      )}
    </fieldset>
  );
}

