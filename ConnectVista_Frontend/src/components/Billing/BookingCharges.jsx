import { inr2 } from './billing';

const PAID_STATES = ['paid', 'fully-paid', 'visiting-paid'];

const Line = ({ label, hint, value, tone, strong }) => (
  <div className={`flex items-baseline justify-between gap-4 py-1 text-sm ${strong ? 'border-t border-line pt-2 font-semibold' : ''}`}>
    <dt className="min-w-0 text-ink-2">{label}{hint && <span className="block text-xs font-normal text-ink-3">{hint}</span>}</dt>
    <dd className={`tnum shrink-0 ${tone || 'text-ink'}`}>{inr2(value)}</dd>
  </div>
);

/**
 * Charges recorded on a booking (booking.visitingCharge / extraCharge / platformFee / totalPrice).
 * `role` 'provider' hides the customer-side platform fee line.
 */
export default function BookingCharges({ booking, role = 'seeker' }) {
  const b = booking;
  const visitingPaid = b.visitingPaidAmount > 0 || PAID_STATES.includes(b.paymentStatus);
  const completed = b.status === 'completed';
  return (
    <dl aria-label="Booking charges" className="rounded-card bg-surface-2 px-4 py-2.5">
      {b.visitingCharge > 0 && (
        <Line label="Visiting charge" hint={visitingPaid ? 'Paid online when booking' : 'Due when the booking is confirmed'} value={b.visitingCharge} />
      )}
      {b.extraCharge > 0 && (
        <Line label="Urgent surcharge" hint={completed ? 'See the invoice for what was billed' : 'Estimate. Billed through the final invoice.'} value={b.extraCharge} tone="text-ink-3" />
      )}
      {role === 'seeker' && b.platformFee > 0 && !completed && <Line label="Service fee" value={b.platformFee} />}
      <Line label={completed ? 'Final total (invoice)' : 'Booking payment'} value={b.totalPrice} strong />
      {completed && !b.invoiceId && <p className="pb-1 text-xs text-ink-3">Invoice pending.</p>}
    </dl>
  );
}
