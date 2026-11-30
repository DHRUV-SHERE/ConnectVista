import { memo } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar, MapPin, Phone, Mail, CheckCircle2, XCircle, MessageCircle, StickyNote, Play, RefreshCw, Info,
} from 'lucide-react';
import { Button, Badge, cx } from '../ui';
import { STATUS, formatDate, formatTime, contactOf } from './BookingsUtils';

/* ---------- shared helpers ---------- */

const PAYMENT = {
  paid: { label: 'Paid', tone: 'success' },
  'fully-paid': { label: 'Paid', tone: 'success' },
  'visiting-paid': { label: 'Visit paid', tone: 'success' },
  pending: { label: 'Payment pending', tone: 'warning' },
  refunded: { label: 'Refunded', tone: 'danger' },
};

const initials = (name) =>
  name ? name.split(' ').filter(Boolean).map((p) => p[0]).join('').toUpperCase().slice(0, 2) : 'C';

const addressLine = (a) =>
  a ? [a.street, a.city, a.state].filter(Boolean).join(', ') : '';

const isOpen = (s) => s === 'accepted' || s === 'confirmed';

/* ---------- small pieces ---------- */

function Avatar({ seeker }) {
  const has = seeker?.profileImage && seeker.profileImage !== 'default-avatar.png';
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-soft text-sm font-semibold text-brand-ink">
      {has ? (
        <img src={seeker.profileImage} alt="" width="40" height="40" loading="lazy" className="size-full object-cover" />
      ) : (
        <span aria-hidden="true">{initials(seeker?.name)}</span>
      )}
    </span>
  );
}

function StatusBadges({ booking }) {
  const s = STATUS[booking.status] || { label: 'Unknown', tone: 'neutral' };
  const p = PAYMENT[booking.paymentStatus];
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge tone={s.tone} dot>{s.label}</Badge>
      {p && <Badge tone={p.tone}>{p.label}</Badge>}
      {booking.rescheduleRequest?.status === 'pending' && <Badge tone="warning" icon={<RefreshCw size={12} aria-hidden="true" />}>Reschedule requested</Badge>}
      {booking.priority === 'urgent' && <Badge tone="danger">Urgent</Badge>}
    </div>
  );
}

function ContactIcons({ seeker }) {
  const phone = contactOf(seeker).phone;
  const email = contactOf(seeker).email;
  if (!phone && !email) return null;
  return (
    <>
      {phone && (
        <Button as="a" href={`tel:${phone}`} variant="ghost" size="sm" aria-label={`Call ${seeker?.name || 'customer'}`} className="px-2.5">
          <Phone size={16} aria-hidden="true" />
        </Button>
      )}
      {email && (
        <Button as="a" href={`mailto:${email}`} variant="ghost" size="sm" aria-label={`Email ${seeker?.name || 'customer'}`} className="px-2.5">
          <Mail size={16} aria-hidden="true" />
        </Button>
      )}
    </>
  );
}

function Actions({ booking, busy, onAccept, onReject, onComplete, onCancel, onStart, onDetail, onReschedule, block }) {
  const id = booking._id;
  const wrap = cx('flex flex-wrap items-center gap-2', block && 'w-full');
  const grow = block ? 'flex-1' : '';
  const details = onDetail && (
    <Button size="sm" variant="ghost" aria-label="View booking details" onClick={() => onDetail(id)} iconLeft={<Info size={16} aria-hidden="true" />}>Details</Button>
  );
  const resched = booking.rescheduleRequest?.status === 'pending' && onReschedule && (
    <Button size="sm" variant="soft" className={grow} disabled={busy} onClick={() => onReschedule(id)} iconLeft={<RefreshCw size={16} aria-hidden="true" />}>Review new time</Button>
  );
  if (booking.status === 'pending') {
    return (
      <div className={wrap}>
        <Button size="sm" className={grow} loading={busy} onClick={() => onAccept(id)} iconLeft={<CheckCircle2 size={16} aria-hidden="true" />}>Accept</Button>
        <Button size="sm" variant="secondary" className={grow} disabled={busy} onClick={() => onReject(id)} iconLeft={<XCircle size={16} aria-hidden="true" />}>Reject</Button>
        {details}
      </div>
    );
  }
  if (isOpen(booking.status) || booking.status === 'in-progress') {
    const started = booking.status === 'in-progress';
    return (
      <div className={wrap}>
        {resched}
        {!started && onStart && (
          <Button size="sm" className={grow} loading={busy} onClick={() => onStart(id)} iconLeft={<Play size={16} aria-hidden="true" />}>Start job</Button>
        )}
        <Button size="sm" variant={started ? 'primary' : 'secondary'} className={grow} disabled={busy} onClick={() => onComplete(booking)} iconLeft={<CheckCircle2 size={16} aria-hidden="true" />}>Complete</Button>
        <Button as={Link} to={`/service-provider/chat/${id}`} size="sm" variant="soft" aria-label="Chat with customer" iconLeft={<MessageCircle size={16} aria-hidden="true" />}>Chat</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onCancel(id)}>Cancel</Button>
        {details}
        <ContactIcons seeker={booking.seekerId} />
      </div>
    );
  }
  return (
    <div className={wrap}>
      {booking.status === 'completed' && (
        <Button as={Link} to={`/service-provider/chat/${id}`} size="sm" variant="soft" aria-label="Chat with customer" iconLeft={<MessageCircle size={16} aria-hidden="true" />}>Chat</Button>
      )}
      {details}
      <ContactIcons seeker={booking.seekerId} />
    </div>
  );
}

/* ---------- mobile / calendar card ---------- */

export const BookingCard = memo(function BookingCard({ booking, busy, onAccept, onReject, onComplete, onCancel, onStart, onDetail, onReschedule }) {
  const seeker = booking.seekerId;
  const addr = addressLine(booking.serviceAddress);
  return (
    <article className="rounded-card border border-line bg-surface p-4" aria-label={`Booking for ${seeker?.name || 'customer'}`}>
      <div className="flex items-start gap-3">
        <Avatar seeker={seeker} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-ink break-words">{seeker?.name || 'Customer'}</h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-2">
            <Calendar size={14} aria-hidden="true" className="shrink-0" />
            <span className="break-words">{formatDate(booking.bookingDate)}{booking.bookingTime ? `, ${formatTime(booking.bookingTime)}` : ''}</span>
          </p>
        </div>
        <p className="tnum shrink-0 font-semibold text-ink">{'₹'}{booking.totalPrice}</p>
      </div>

      <div className="mt-3"><StatusBadges booking={booking} /></div>

      {(addr || booking.additionalNote || booking.cancellationReason || contactOf(seeker).phone) && (
        <dl className="mt-3 space-y-1.5 text-sm text-ink-2">
          {contactOf(seeker).phone && (
            <div className="flex items-center gap-2"><Phone size={14} aria-hidden="true" className="shrink-0" /><dd><a className="hover:underline" href={`tel:${contactOf(seeker).phone}`}>{contactOf(seeker).phone}</a></dd></div>
          )}
          {addr && <div className="flex items-start gap-2"><MapPin size={14} aria-hidden="true" className="mt-1 shrink-0" /><dd className="break-words">{addr}</dd></div>}
          {booking.additionalNote && <div className="flex items-start gap-2"><StickyNote size={14} aria-hidden="true" className="mt-1 shrink-0" /><dd className="break-words">{booking.additionalNote}</dd></div>}
          {booking.cancellationReason && <div className="flex items-start gap-2 text-danger"><XCircle size={14} aria-hidden="true" className="mt-1 shrink-0" /><dd className="break-words">Reason: {booking.cancellationReason}</dd></div>}
        </dl>
      )}

      <div className="mt-4 border-t border-line pt-3">
        <Actions booking={booking} busy={busy} onAccept={onAccept} onReject={onReject} onComplete={onComplete} onCancel={onCancel} onStart={onStart} onDetail={onDetail} onReschedule={onReschedule} block />
      </div>
    </article>
  );
});

/* ---------- desktop table row ---------- */

export const BookingRow = memo(function BookingRow({ booking, busy, onAccept, onReject, onComplete, onCancel, onStart, onDetail, onReschedule }) {
  const seeker = booking.seekerId;
  const addr = addressLine(booking.serviceAddress);
  return (
    <tr className="border-t border-line align-top hover:bg-surface-2/60">
      <td className="px-4 py-4">
        <div className="flex items-start gap-3">
          <Avatar seeker={seeker} />
          <div className="min-w-0">
            <p className="font-semibold text-ink break-words">{seeker?.name || 'Customer'}</p>
            {contactOf(seeker).email && <p className="text-sm text-ink-2 break-all">{contactOf(seeker).email}</p>}
            {addr && <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-3"><MapPin size={14} aria-hidden="true" className="mt-0.5 shrink-0" /><span className="break-words">{addr}</span></p>}
            {booking.additionalNote && <p className="mt-1 text-sm text-ink-3 break-words line-clamp-2" title={booking.additionalNote}>Note: {booking.additionalNote}</p>}
            {booking.cancellationReason && <p className="mt-1 text-sm text-danger break-words">Reason: {booking.cancellationReason}</p>}
          </div>
        </div>
      </td>
      <td className="px-4 py-4 whitespace-nowrap">
        <p className="text-ink">{formatDate(booking.bookingDate)}</p>
        <p className="text-sm text-ink-2">{formatTime(booking.bookingTime)}</p>
      </td>
      <td className="px-4 py-4 tnum font-semibold text-ink whitespace-nowrap">{'₹'}{booking.totalPrice}</td>
      <td className="px-4 py-4"><StatusBadges booking={booking} /></td>
      <td className="px-4 py-4">
        <Actions booking={booking} busy={busy} onAccept={onAccept} onReject={onReject} onComplete={onComplete} onCancel={onCancel} onStart={onStart} onDetail={onDetail} onReschedule={onReschedule} />
      </td>
    </tr>
  );
});
