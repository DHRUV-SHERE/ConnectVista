import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cx } from './ui';

/**
 * Row action overflow menu.
 * actions: [{ label, icon, onClick, tone: 'danger'?, hidden?, disabled? }]
 */
export default function RowMenu({ actions, label = 'Row actions' }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const visible = actions.filter((a) => !a.hidden);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  if (!visible.length) return null;

  return (
    <div className="relative inline-block" ref={root}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        className="grid size-8 place-items-center rounded-control text-ink-3 hover:bg-surface-2 hover:text-ink transition-colors"
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute right-0 top-full z-30 mt-1 min-w-44 rounded-card border border-line bg-surface p-1 shadow-lg animate-pop"
        >
          {visible.map((a) => (
            <li key={a.label} role="none">
              <button
                role="menuitem"
                type="button"
                disabled={a.disabled}
                onClick={(e) => { e.stopPropagation(); setOpen(false); a.onClick?.(); }}
                className={cx(
                  'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors disabled:opacity-50',
                  a.tone === 'danger' ? 'text-danger hover:bg-danger-soft' : 'text-ink hover:bg-surface-2'
                )}
              >
                {a.icon && <a.icon size={15} aria-hidden="true" />}
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
