import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Flag, MessageCircle, FileText } from 'lucide-react';
import ReportModal from '../Common/ReportModal';
import { Badge, Button, Modal, Textarea } from '../ui';
import { STATUS, formatDate, formatTime, contactOf } from './BookingsUtils';
import BookingCharges from '../Billing/BookingCharges';

const BY = { seeker: 'Customer', provider: 'You', admin: 'Admin', system: 'System' };

const fmtAt = (d) => {
  const dt = d ? new Date(d) : null;
  return dt && !Number.isNaN(dt.getTime())
    ? dt.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
};

const Row = ({ label, children }) => (
  <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
    <dt className="w-32 shrink-0 text-sm text-ink-3">{label}</dt>
    <dd className="min-w-0 break-words text-sm text-ink">{children}</dd>
  </div>
);

/** Booking details with the statusHistory timeline. */
export default function BookingDetailModal({ booking, onClose, onComplete }) {
  const [reportTarget, setReportTarget] = useState(null);
  const history = booking?.statusHistory || [];
  const rr = booking?.rescheduleRequest;
  const s = booking ? STATUS[booking.status] || { label: booking.status, tone: 'neutral' } : null;
  return (
    <>
    <Modal open={Boolean(booking)} onClose={onClose} title="Booking details" description={booking?.seekerId?.name ? `Customer: ${booking.seekerId.name}` : undefined} size="md"
      footer={<>
        {booking?.seekerId?._id && <Button variant="ghost" className="mr-auto" iconLeft={<Flag size={15} aria-hidden="true" />} onClick={() => setReportTarget({ type: 'seeker', id: booking.seekerId._id })}>Report customer</Button>}
        {booking && ['accepted', 'confirmed', 'in-progress'].includes(booking.status) && onComplete && (
          <Button variant="secondary" iconLeft={<FileText size={15} aria-hidden="true" />} onClick={() => { onClose(); onComplete(booking); }}>Complete &amp; invoice</Button>
        )}
        {booking && ['completed', 'accepted', 'confirmed', 'in-progress'].includes(booking.status) && (
          <Button as={Link} to={`/service-provider/chat/${booking._id}`} variant="soft" iconLeft={<MessageCircle size={15} aria-hidden="true" />}>Chat</Button>
        )}
        {booking?.status === 'completed' && (
          <Button as={Link} to="/service-provider/invoices" variant="secondary" iconLeft={<FileText size={15} aria-hidden="true" />}>View invoice</Button>
        )}
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </>}>
      {booking && (
        <div className="flex flex-col gap-5">
          <dl className="flex flex-col gap-2.5">
            <Row label="Status"><Badge tone={s.tone} dot>{s.label}</Badge></Row>
            {contactOf(booking.seekerId).phone && <Row label="Phone"><a className="text-brand hover:underline" href={`tel:${contactOf(booking.seekerId).phone}`}>{contactOf(booking.seekerId).phone}</a></Row>}
            {contactOf(booking.seekerId).email && <Row label="Email"><a className="break-all text-brand hover:underline" href={`mailto:${contactOf(booking.seekerId).email}`}>{contactOf(booking.seekerId).email}</a></Row>}
            {booking.serviceAddress?.street && <Row label="Address">{[booking.serviceAddress.street, booking.serviceAddress.city, booking.serviceAddress.state, booking.serviceAddress.pinCode].filter(Boolean).join(', ')}</Row>}
            <Row label="Schedule">{formatDate(booking.bookingDate)}{booking.bookingTime ? `, ${formatTime(booking.bookingTime)}` : ''}</Row>
            {booking.additionalNote && <Row label="Customer note">{booking.additionalNote}</Row>}
            {booking.cancellationReason && <Row label="Cancel reason">{booking.cancellationReason}</Row>}
          </dl>

          <section aria-label="Charges">
            <h3 className="mb-2 text-sm font-semibold text-ink">Charges</h3>
            <BookingCharges booking={booking} role="provider" />
          </section>

          {rr && (
            <section aria-label="Reschedule request" className="rounded-card border border-line bg-surface-2 p-3 text-sm">
              <p className="mb-1 flex items-center gap-2 font-semibold text-ink">
                Reschedule request
                <Badge tone={rr.status === 'pending' ? 'warning' : rr.status === 'accepted' ? 'success' : 'danger'}>{rr.status}</Badge>
              </p>
              <p className="tnum flex flex-wrap items-center gap-1.5 text-ink-2">
                {formatDate(rr.previousDate)} {formatTime(rr.previousTime)} <ArrowRight size={14} aria-hidden="true" /> {formatDate(rr.proposedDate)} {formatTime(rr.proposedTime)}
              </p>
              {rr.reason && <p className="mt-1 text-ink-3">Reason: {rr.reason}</p>}
              {rr.responseNote && <p className="mt-1 text-ink-3">Your note: {rr.responseNote}</p>}
            </section>
          )}

          <section aria-label="Status history">
            <h3 className="mb-3 text-sm font-semibold text-ink">History</h3>
            {history.length === 0 ? (
              <p className="text-sm text-ink-3">No history recorded.</p>
            ) : (
              <ol className="relative ml-2 flex flex-col gap-4 border-l border-line pl-5">
                {history.map((h, i) => {
                  const hs = STATUS[h.status] || { label: h.status, dot: 'bg-ink-3' };
                  return (
                    <li key={`${h.status}-${h.at}-${i}`} className="relative">
                      <span className={`absolute -left-[26px] top-1.5 size-2.5 rounded-full ring-4 ring-surface ${hs.dot || 'bg-ink-3'}`} aria-hidden="true" />
                      <p className="text-sm font-medium text-ink">{hs.label || h.status} <span className="font-normal text-ink-3">by {BY[h.by] || h.by}</span></p>
                      <p className="tnum text-xs text-ink-3">{fmtAt(h.at)}</p>
                      {h.note && <p className="mt-0.5 text-sm text-ink-2 break-words">{h.note}</p>}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      )}
    </Modal>
    <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} />
    </>
  );
}

/** Accept / reject a pending reschedule request. */
export function RescheduleModal({ booking, busy, onClose, onRespond }) {
  const [note, setNote] = useState('');
  const id = booking?._id;
  useEffect(() => { setNote(''); }, [id]);
  const rr = booking?.rescheduleRequest;
  return (
    <Modal
      open={Boolean(booking)}
      onClose={onClose}
      title="Reschedule requested"
      description={booking?.seekerId?.name ? `${booking.seekerId.name} asked to move this booking.` : undefined}
      size="sm"
      footer={booking && (
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Later</Button>
          <Button variant="secondary" disabled={busy} onClick={() => onRespond(id, 'reject', note.trim())}>Decline</Button>
          <Button loading={busy} onClick={() => onRespond(id, 'accept', note.trim())}>Accept new time</Button>
        </>
      )}
    >
      {rr && (
        <div className="flex flex-col gap-4">
          <div className="rounded-card border border-line bg-surface-2 p-3 text-sm">
            <p className="text-ink-3">Current</p>
            <p className="tnum font-medium text-ink">{formatDate(rr.previousDate)}, {formatTime(rr.previousTime)}</p>
            <p className="mt-2 text-ink-3">Requested</p>
            <p className="tnum font-medium text-brand">{formatDate(rr.proposedDate)}, {formatTime(rr.proposedTime)}</p>
            {rr.reason && <p className="mt-2 text-ink-2">Reason: {rr.reason}</p>}
          </div>
          <Textarea label="Note to customer (optional)" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
    </Modal>
  );
}
