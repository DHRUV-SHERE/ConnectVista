import { TrendingUp, TrendingDown } from 'lucide-react';
import { cx } from './cx';
import Skeleton from './Skeleton';

/**
 * StatCard - a single KPI
 * @prop label, value (string|number), hint (small text)
 * @prop icon lucide icon component
 * @prop trend number (percent; positive = up). Optional.
 * @prop loading show skeleton
 */
export default function StatCard({ label, value, hint, icon: Icon, trend, loading = false, className }) {
  return (
    <div className={cx('min-w-0 rounded-card border border-line bg-surface p-5 shadow-xs max-sm:p-3.5', className)}>
      <div className="flex items-start justify-between gap-2 sm:items-center sm:gap-3">
        <p className="min-w-0 text-sm font-medium text-ink-2">{label}</p>
        {Icon && (
          <span className="grid size-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand max-sm:size-8">
            <Icon size={18} aria-hidden="true" />
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-24" />
      ) : (
        <p className="tnum mt-2 font-display text-3xl font-semibold max-sm:text-2xl tracking-tight text-ink">{value}</p>
      )}
      <div className="mt-1.5 flex items-center gap-2 text-sm text-ink-3">
        {trend != null && !loading && (
          <span className={cx('inline-flex items-center gap-1 font-medium tnum', trend >= 0 ? 'text-success' : 'text-danger')}>
            {trend >= 0 ? <TrendingUp size={14} aria-hidden="true" /> : <TrendingDown size={14} aria-hidden="true" />}
            {Math.abs(trend)}%
          </span>
        )}
        {hint && <span>{hint}</span>}
      </div>
    </div>
  );
}
