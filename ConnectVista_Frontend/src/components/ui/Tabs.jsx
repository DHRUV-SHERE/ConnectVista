import { useId, useRef } from 'react';
import { cx } from './cx';

/**
 * Tabs (controlled, keyboard accessible: Left/Right/Home/End)
 * @prop tabs   [{ id, label, count?, icon? }]
 * @prop value  active tab id
 * @prop onChange(id)
 * @prop variant 'underline' | 'pill'
 * Render your own panel below.
 */
export default function Tabs({ tabs, value, onChange, variant = 'underline', className, 'aria-label': ariaLabel = 'Sections' }) {
  const prefix = useId();
  const refs = useRef({});

  const onKeyDown = (e) => {
    const i = tabs.findIndex((t) => t.id === value);
    let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = tabs.length - 1;
    if (n === null) return;
    e.preventDefault();
    onChange(tabs[n].id);
    refs.current[tabs[n].id]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cx(
        'flex gap-1 overflow-x-auto max-w-full',
        variant === 'underline' ? 'border-b border-line' : 'p-1 bg-surface-2 rounded-control w-fit',
        className
      )}
    >
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[t.id] = el; }}
            id={`${prefix}-${t.id}`}
            role="tab"
            type="button"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cx(
              'inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium transition-colors duration-150 cursor-pointer',
              variant === 'underline'
                ? cx('px-3.5 py-3 -mb-px border-b-2', active ? 'border-brand text-ink' : 'border-transparent text-ink-3 hover:text-ink')
                : cx('px-3.5 py-1.5 rounded-lg', active ? 'bg-surface text-ink shadow-xs' : 'text-ink-3 hover:text-ink')
            )}
          >
            {t.icon}
            {t.label}
            {t.count != null && (
              <span className={cx('tnum rounded-full px-1.5 text-xs leading-5', active ? 'bg-brand-soft text-brand-ink' : 'bg-surface-2 text-ink-3')}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
