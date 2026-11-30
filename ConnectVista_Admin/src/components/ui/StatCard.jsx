import { Link } from 'react-router-dom';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { cx } from './cx';
import Skeleton from './Skeleton';

/** StatCard - a single KPI. icon = lucide component; trend = percent (optional); to = optional in-app link (whole card). */
export default function StatCard({ label, value, hint, icon: Icon, trend, loading = false, to, className }) {
  const Root = to ? Link : 'div';
  return (
    <Root {...(to ? { to } : {})} className={cx('block rounded-card border border-line bg-surface p-4', to && 'transition-colors hover:border-brand/50 hover:bg-surface-2/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20', className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-ink-2">{label}</p>
        {Icon && (
          <span className="grid size-8 place-items-center rounded-control bg-brand-soft text-brand">
            <Icon size={16} aria-hidden="true" />
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-7 w-24" />
      ) : (
        <p className="tnum mt-1.5 font-display text-2xl font-semibold tracking-tight text-ink">{value}</p>
      )}
      {(hint || (trend != null && !loading)) && (
        <div className="mt-1 flex items-center gap-2 text-xs text-ink-3">
          {trend != null && !loading && (
            <span className={cx('inline-flex items-center gap-1 font-medium tnum', trend >= 0 ? 'text-success' : 'text-danger')}>
              {trend >= 0 ? <TrendingUp size={13} aria-hidden="true" /> : <TrendingDown size={13} aria-hidden="true" />}
              {Math.abs(trend)}%
            </span>
          )}
          {hint && <span>{hint}</span>}
        </div>
      )}
    </Root>
  );
}
