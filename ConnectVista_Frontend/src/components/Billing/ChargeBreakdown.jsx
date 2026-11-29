import { cx } from '../ui';
import { inr2 } from './billing';

const Line = ({ label, hint, value, tone, strong, negative }) => (
  <div className={cx('flex items-baseline justify-between gap-4 py-1.5 text-sm', strong && 'border-t border-line pt-2.5 font-semibold')}>
    <dt className={cx('min-w-0', strong ? 'text-ink' : 'text-ink-2')}>
      {label}
      {hint && <span className="block text-xs font-normal text-ink-3">{hint}</span>}
    </dt>
    <dd className={cx('tnum shrink-0', tone || 'text-ink', strong && 'font-display text-lg')}>{negative ? '-' : ''}{inr2(value)}</dd>
  </div>
);

/**
 * Charge breakdown for an invoice detail (`breakdown` from GET /invoices/:id).
 * Zero-value optional lines are hidden; totals always show.
 */
export default function ChargeBreakdown({ breakdown, role, paid }) {
  const b = breakdown;
  return (
    <dl aria-label="Charge breakdown" className="rounded-card bg-surface-2 px-4 py-3">
      {(b.items || []).map((it, i) => <Line key={i} label={it.description} value={it.amount} />)}
      {b.visitingCharge > 0 && <Line label="Visiting charge" hint="Fixed inspection fee" value={b.visitingCharge} />}
      {b.extraCharge > 0 && <Line label="Urgent surcharge on booking" hint="Informational. Only the items above are billed." value={b.extraCharge} tone="text-ink-3" />}
      {b.discount > 0 && <Line label="Discount" value={b.discount} negative tone="text-success" />}
      <Line label="Invoice total" value={b.grandTotal} strong />
      {b.visitingPaid > 0 && <Line label="Visiting charge paid online" hint="Already collected when booking" value={b.visitingPaid} negative tone="text-success" />}
      <Line label={paid ? 'Amount settled' : 'Balance payable'} value={paid ? b.amountDue : b.payable} strong />
      {role !== 'seeker' && b.platformFee != null && (
        <>
          <Line label="Platform fee" value={b.platformFee} negative tone="text-ink-3" />
          <Line label="Your net earnings" value={b.netEarnings} tone="text-success" />
        </>
      )}
    </dl>
  );
}
