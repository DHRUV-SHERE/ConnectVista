import { useMemo, useState } from 'react';
import { CalendarCheck, Eye } from 'lucide-react';
import { Modal, PageHeader, StatCard } from '../components/ui';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import { EMPTY_RANGE } from '../lib/format';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import { useServerList } from '../hooks/useServerList';
import { getBookings } from '../services/api';
import { formatCurrency, formatDate, formatDateTime, titleCase } from '../lib/format';

const STATUSES = ['pending', 'accepted', 'confirmed', 'in-progress', 'completed', 'cancelled', 'rejected', 'disputed'];
const PAYMENTS = ['pending', 'paid', 'fully-paid', 'visiting-paid', 'failed', 'refunded'];

const ref = (b) => `BK-${String(b._id).slice(-6).toUpperCase()}`;

function Detail({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 break-words text-right text-ink">{children ?? '-'}</dd>
    </div>
  );
}

export default function Bookings() {
  const [status, setStatus] = useState('all');
  const [payment, setPayment] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);

  const list = useServerList(getBookings, {
    status: status, paymentStatus: payment,
    from: range.from, to: range.to, dateField: range.from || range.to ? 'bookingDate' : undefined,
  });
  const data = list.rows;

  const totals = useMemo(() => ({
    value: data.reduce((s, b) => s + (b.totalPrice || 0), 0),
    fees: data.reduce((s, b) => s + (b.status === 'completed' ? b.platformFee || 0 : 0), 0),
    completed: data.filter((b) => b.status === 'completed').length,
  }), [data]);

  const columns = [
    { key: 'ref', header: 'Booking', accessor: ref, primary: true, render: (b) => <span className="font-medium text-ink">{ref(b)}</span> },
    { key: 'seeker', header: 'Seeker', accessor: (b) => b.seekerId?.name },
    { key: 'provider', header: 'Provider', accessor: (b) => b.providerId?.businessName },
    { key: 'service', header: 'Service', accessor: (b) => b.serviceId?.name },
    { key: 'date', header: 'Date', accessor: (b) => new Date(b.bookingDate || b.createdAt).getTime(),
      render: (b) => formatDate(b.bookingDate || b.createdAt), csv: (b) => formatDate(b.bookingDate || b.createdAt) },
    { key: 'amount', header: 'Amount', align: 'right', accessor: (b) => b.totalPrice || 0, render: (b) => formatCurrency(b.totalPrice), csv: (b) => b.totalPrice || 0 },
    { key: 'fee', header: 'Platform fee', align: 'right', defaultHidden: true, accessor: (b) => b.platformFee || 0, render: (b) => formatCurrency(b.platformFee), csv: (b) => b.platformFee || 0 },
    { key: 'payment', header: 'Payment', accessor: (b) => b.paymentStatus, render: (b) => <StatusBadge status={b.paymentStatus} /> },
    { key: 'status', header: 'Status', accessor: (b) => b.status, render: (b) => <StatusBadge status={b.status} /> },
  ];

  return (
    <div>
      <PageHeader title="Bookings" description="Every booking across the marketplace." />

      <section aria-label="Totals for current filters" className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Matching bookings" value={list.total} icon={CalendarCheck} loading={list.loading && !data.length} hint="All pages, current filters" />
        <StatCard label="Gross value" value={formatCurrency(totals.value)} loading={list.loading && !data.length} hint={`Sum of totals on this page (${data.length})`} />
        <StatCard label="Platform fees" value={formatCurrency(totals.fees)} loading={list.loading && !data.length} hint={`Completed bookings on this page (${totals.completed})`} />
      </section>

      <DataTable
        caption="Bookings"
        columns={columns}
        {...list.tableProps}
        searchPlaceholder="Search full booking ID, seeker or provider"
        exportName="bookings"
        rowActions={(b) => [{ label: 'View details', icon: Eye, onClick: () => setSelected(b) }]}
        onRowClick={setSelected}
        emptyIcon={CalendarCheck}
        emptyTitle="No bookings"
        emptyDescription="No bookings match these filters."
        filters={
          <>
            <FilterSelect label="Booking status" value={status} onChange={setStatus}
              options={[{ value: 'all', label: 'All statuses' }, ...STATUSES.map((s) => ({ value: s, label: titleCase(s) }))]} />
            <FilterSelect label="Payment status" value={payment} onChange={setPayment}
              options={[{ value: 'all', label: 'All payments' }, ...PAYMENTS.map((s) => ({ value: s, label: titleCase(s) }))]} />
            <DateRange value={range} onChange={setRange} label="Booking date" />
          </>
        }
      />

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `Booking ${ref(selected)}` : ''} description={selected ? `Created ${formatDateTime(selected.createdAt)}` : ''}>
        {selected && (
          <dl>
            <Detail label="Booking ID"><span className="select-all font-mono text-xs">{selected._id}</span></Detail>
            <Detail label="Status"><StatusBadge status={selected.status} /></Detail>
            <Detail label="Payment"><StatusBadge status={selected.paymentStatus} /></Detail>
            <Detail label="Seeker">{selected.seekerId?.name}{selected.seekerId?.email ? ` (${selected.seekerId.email})` : ''}</Detail>
            <Detail label="Provider">{selected.providerId?.businessName}</Detail>
            <Detail label="Service">{selected.serviceId?.name}</Detail>
            <Detail label="Scheduled">{formatDate(selected.bookingDate)}{selected.bookingTime ? `, ${selected.bookingTime}` : ''}</Detail>
            <Detail label="Base price">{formatCurrency(selected.basePrice)}</Detail>
            <Detail label="Visiting charge">{formatCurrency(selected.visitingCharge)}</Detail>
            <Detail label="Extra charge">{formatCurrency(selected.extraCharge)}</Detail>
            <Detail label="Platform fee">{formatCurrency(selected.platformFee)}</Detail>
            <Detail label="Total"><strong>{formatCurrency(selected.totalPrice)}</strong></Detail>
            {selected.additionalNote && <Detail label="Note">{selected.additionalNote}</Detail>}
            {selected.cancellationReason && <Detail label="Cancellation reason">{selected.cancellationReason}</Detail>}
            {selected.rejectionReason && <Detail label="Rejection reason">{selected.rejectionReason}</Detail>}
          </dl>
        )}
      </Modal>
    </div>
  );
}
