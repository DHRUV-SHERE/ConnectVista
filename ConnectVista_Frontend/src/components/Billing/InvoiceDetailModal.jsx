import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CreditCard, Download, ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import { invoiceAPI } from '../../services/invoiceAPI';
import { Badge, Button, Modal, Skeleton } from '../ui';
import ChargeBreakdown from './ChargeBreakdown';
import { METHOD_LABEL, PAY_TONE, fmtDateTime, inr2, payLabel } from './billing';

const Row = ({ label, children }) => (
  <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
    <dt className="w-32 shrink-0 text-sm text-ink-3">{label}</dt>
    <dd className="min-w-0 break-words text-sm text-ink">{children || '-'}</dd>
  </div>
);

/**
 * Full invoice view (GET /invoices/:id): parties, booking link, charge breakdown, payments, timeline.
 * @prop invoice  list row (its number shows while the detail loads) or null to close
 * @prop role     'seeker' | 'provider'
 * @prop onPay    seeker only: (invoice) => void
 * @prop paying   seeker only: shows a spinner on the pay button while a payment runs
 * @prop version  change to force a reload (e.g. after a payment)
 */
export default function InvoiceDetailModal({ invoice, role, onClose, onPay, paying, version = 0 }) {
  const id = invoice?._id;
  const [state, setState] = useState({ id: null, status: 'loading', data: null });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await invoiceAPI.getInvoice(id);
      setState({ id, status: res.success ? 'ready' : 'error', data: res.success ? res.data : null });
    } catch {
      setState({ id, status: 'error', data: null });
    }
  }, [id]);
  useEffect(() => { load(); }, [load, version]);

  // ignore a stale result from a previously opened invoice
  const current = state.id === id ? state : { status: 'loading', data: null };
  const d = current.data;
  const awaiting = d && d.paymentMethod === 'online' && d.paymentStatus === 'pending';
  const bookingLink = role === 'provider' ? '/service-provider/bookings' : '/user/bookings';

  const retry = () => { setState({ id: null, status: 'loading', data: null }); load(); };

  const download = async () => {
    setBusy(true);
    try {
      // jsPDF is only fetched when a PDF is requested
      const { generateInvoicePDF } = await import('../../utils/invoicePDF');
      await generateInvoicePDF(d);
    } catch (e) {
      console.error('PDF error:', e);
      toast.error('Could not generate the PDF');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      size="lg"
      title={invoice ? `Invoice ${invoice.invoiceNumber}` : ''}
      description={d ? `Issued ${fmtDateTime(d.createdAt)}` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          {d && <Button variant="secondary" loading={busy} iconLeft={<Download size={15} aria-hidden="true" />} onClick={download}>PDF</Button>}
          {role === 'seeker' && awaiting && (
            <Button loading={Boolean(paying)} iconLeft={<CreditCard size={15} aria-hidden="true" />} onClick={() => onPay?.(d)}>
              Pay {inr2(d.breakdown.payable)}
            </Button>
          )}
        </>
      }
    >
      {current.status === 'loading' && (
        <div className="flex flex-col gap-3" aria-busy="true"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-32 w-full" /><Skeleton className="h-24 w-full" /></div>
      )}
      {current.status === 'error' && (
        <div role="alert" className="flex flex-col items-center gap-3 py-6 text-center">
          <AlertCircle size={28} className="text-danger" aria-hidden="true" />
          <p className="text-sm text-ink-2">Could not load this invoice.</p>
          <Button size="sm" variant="secondary" onClick={retry}>Retry</Button>
        </div>
      )}
      {d && current.status === 'ready' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={PAY_TONE[d.paymentStatus] || 'neutral'} dot>{payLabel(d, role)}</Badge>
            <Badge tone={d.paymentMethod === 'online' ? 'brand' : 'neutral'}>{METHOD_LABEL[d.paymentMethod] || d.paymentMethod}</Badge>
            {d.refund?.required && <Badge tone="warning">Refund pending</Badge>}
            {d.refund?.status === 'refunded' && !d.refund.required && <Badge tone="neutral">Refunded</Badge>}
          </div>

          {d.refund?.required && (
            <p role="status" className="rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning">
              {role === 'seeker'
                ? 'A duplicate payment was detected for this invoice. It has been flagged and will be refunded to your original payment method.'
                : 'A duplicate customer payment on this invoice was flagged and is being refunded by ConnectVista. It does not affect your earnings.'}
            </p>
          )}

          <dl className="flex flex-col gap-2.5">
            <Row label={role === 'provider' ? 'Customer' : 'Provider'}>
              {role === 'provider' ? d.seekerId?.name : (d.providerId?.businessName || d.providerId?.name)}
            </Row>
            <Row label="Service">{d.booking?.serviceName}</Row>
            {d.booking?.bookingDate && (
              <Row label="Booking date">{new Date(d.booking.bookingDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}{d.booking.bookingTime ? `, ${d.booking.bookingTime}` : ''}</Row>
            )}
            <Row label="Booking">
              <Link to={bookingLink} onClick={onClose} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                BK-{String(d.bookingId).slice(-6).toUpperCase()} <ExternalLink size={13} aria-hidden="true" />
              </Link>
            </Row>
          </dl>

          <section aria-label="Charges">
            <h3 className="mb-2 text-sm font-semibold text-ink">Charges</h3>
            <ChargeBreakdown breakdown={d.breakdown} role={role} paid={d.paymentStatus === 'paid'} />
          </section>

          {d.payments?.length > 0 && (
            <section aria-label="Payments">
              <h3 className="mb-2 text-sm font-semibold text-ink">Payments</h3>
              <ul className="divide-y divide-line rounded-card border border-line">
                {d.payments.map((p, i) => (
                  <li key={p._id || i} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-ink">{p.type === 'booking' ? 'Visiting charge' : 'Invoice payment'}</p>
                      <p className="tnum text-xs text-ink-3">{fmtDateTime(p.effectAppliedAt || p.createdAt)}{p.method ? ` · ${METHOD_LABEL[p.method] || p.method}` : ''}{p.cardLast4 ? ` ····${p.cardLast4}` : ''}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="tnum font-semibold text-ink">{inr2(p.amount)}</span>
                      <Badge tone={p.refundStatus === 'refunded' ? 'neutral' : p.refundRequired ? 'warning' : PAY_TONE[p.status] || 'neutral'} className="capitalize">
                        {p.refundStatus === 'refunded' ? 'Refunded' : p.refundRequired ? 'Refund due' : p.status}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Timeline">
            <h3 className="mb-3 text-sm font-semibold text-ink">Timeline</h3>
            <ol className="relative ml-2 flex flex-col gap-4 border-l border-line pl-5">
              {d.timeline.map((t, i) => (
                <li key={`${t.label}-${i}`} className="relative">
                  <span className="absolute -left-[26px] top-1.5 size-2.5 rounded-full bg-brand-solid ring-4 ring-surface" aria-hidden="true" />
                  <p className="text-sm font-medium text-ink">{t.label}</p>
                  <p className="tnum text-xs text-ink-3">{fmtDateTime(t.at)}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </Modal>
  );
}
