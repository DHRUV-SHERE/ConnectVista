import { memo } from 'react';
import { Check, Circle } from 'lucide-react';
import { Card, cx } from '../ui';

/**
 * Profile completeness meter.
 * @prop items [{ id, label, done, section }]  section = tab id to jump to
 * @prop onJump(section)
 */
function ProfileCompleteness({ items, onJump }) {
  const done = items.filter((i) => i.done).length;
  const pct = Math.round((done / items.length) * 100);
  const missing = items.filter((i) => !i.done);

  return (
    <Card as="section" aria-labelledby="profile-completeness" className="mb-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="profile-completeness" className="text-h3 font-semibold text-ink">Profile completeness</h2>
          <p className="mt-0.5 text-sm text-ink-3">
            {missing.length === 0
              ? 'Your profile is complete. Customers see everything they need.'
              : `${missing.length} ${missing.length === 1 ? 'step' : 'steps'} left to a complete profile.`}
          </p>
        </div>
        <p className="tnum font-display text-3xl font-semibold text-ink">{pct}%</p>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Profile completeness"
        className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2"
      >
        <div
          className={cx('h-full rounded-full transition-[width] duration-500 ease-out-expo', pct === 100 ? 'bg-success' : 'bg-brand-solid')}
          style={{ width: `${pct}%` }}
        />
      </div>

      {missing.length > 0 && (
        <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((i) => (
            <li key={i.id}>
              {i.done ? (
                <span className="flex items-center gap-2 rounded-control px-2 py-1.5 text-sm text-ink-3">
                  <Check size={16} className="text-success" aria-hidden="true" />
                  <span className="line-through decoration-line-strong">{i.label}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onJump(i.section)}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm font-medium text-ink hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <Circle size={16} className="text-ink-3" aria-hidden="true" />
                  {i.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default memo(ProfileCompleteness);
