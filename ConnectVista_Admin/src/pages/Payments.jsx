import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Eye, Receipt, Undo2 } from 'lucide-react';
import { Button, Modal, PageHeader, Skeleton, StatCard, Tabs } from '../components/ui';
import ConfirmDialog from '../components/ConfirmDialog';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import { useServerList } from '../hooks/useServerList';
import { getErrorMessage, getInvoice, getInvoices, getPayments, refundPayment } from '../services/api';
import { EMPTY_RANGE, formatCurrency, formatDateTime, titleCase } from '../lib/format';

const TABS = [
  { id: 'invoices', label: 'Invoices' },
  { id: 'payments', label: 'Payments' },
  { id: 'refunds', label: 'Refunds' },
];

function Detail({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 break-words text-right text-ink">{children ?? '-'}</dd>
    </div>
  );
}

const partyName = (p) => p?.businessName || p?.name || '-';
const refundState = (p) => (p.refundStatus === 'refunded' ? 'refunded' : p.refundRequired ? (p.refundStatus === 'processing' ? 'processing' : p.refundStatus === 'failed' ? 'failed' : 'pending') : null);

/* ------------------------------ Invoices ------------------------------ */

function InvoiceDetail({ id, onClose }) {
  const [state, setState] = useState({ id: null, data: null, error: false });
  const load = useCallback(async () => {
    try {
      const res = await getInvoice(id);
      setState({ id, data: res.data.data, error: false });
    } catch {
      setState({ id, data: null, error: true });
    }
  }, [id]);
  useEffect(() => { if (id) load(); }, [id, load]);

  const s = state.id === id ? state : { data: null, error: false };
  const d = s.data;
  const b = d?.breakdown;
  return (
    <Modal open={!!id} onClose={onClose} size="lg" title={d ? `Invoice ${d.invoiceNumber}` : 'Invoice'} description={d ? `Issued ${formatDateTime(d.createdAt)}` : ''}>
      {s.error && <p role="alert" className="text-sm text-danger">Could not load this invoice.</p>}
      {!d && !s.error && <Skeleton lines={6} />}
      {d && (
        <div className="space-y-5">
          <dl>
            <Detail label="Status"><StatusBadge status={d.paymentStatus} /></Detail>
            <Detail label="Method">{titleCase(d.paymentMethod)}</Detail>
            <Detail label="Provider">{partyName(d.providerId)}</Detail>
            <Detail label="Customer">{d.seekerId?.name}{d.seekerId?.email ? ` (${d.seekerId.email})` : ''}</Detail>
            <Detail label="Service">{d.booking?.serviceName}</Detail>
            <Detail label="Booking"><span className="select-all font-mono text-xs">{String(d.bookingId)}</span></Detail>
          </dl>
          <section aria-label="Charges">
            <h3 className="mb-1 text-sm font-semibold text-ink">Charges</h3>
            <dl>
              {(b.items || []).map((it, i) => <Detail key={i} label={it.description}>{formatCurrency(it.amount)}</Detail>)}
              {b.visitingCharge > 0 && <Detail label="Visiting charge">{formatCurrency(b.visitingCharge)}</Detail>}
              {b.extraCharge > 0 && <Detail label="Urgent surcharge on booking (not billed)">{formatCurrency(b.extraCharge)}</Detail>}
              <Detail label="Invoice total"><strong>{formatCurrency(b.grandTotal)}</strong></Detail>
              {b.visitingPaid > 0 && <Detail label="Visiting charge paid online">-{formatCurrency(b.visitingPaid)}</Detail>}
              <Detail label={d.paymentStatus === 'paid' ? 'Settled amount' : 'Balance payable'}><strong>{formatCurrency(d.paymentStatus === 'paid' ? b.amountDue : b.payable)}</strong></Detail>
              <Detail label="Platform fee">{formatCurrency(b.platformFee)}</Detail>
              <Detail label="Provider net earnings">{formatCurrency(b.netEarnings)}</Detail>
            </dl>
          </section>
          {d.payments?.length > 0 && (
            <section aria-label="Payments">
              <h3 className="mb-1 text-sm font-semibold text-ink">Payments</h3>
              <dl>
                {d.payments.map((p) => (
                  <Detail key={p._id} label={`${titleCase(p.type)} ${formatDateTime(p.createdAt)}`}>
                    {formatCurrency(p.amount)} <StatusBadge status={refundState(p) ? `refund ${refundState(p)}` : p.status} tone={refundState(p) ? 'warning' : undefined} />
                    {p.razorpayPaymentId && <span className="block select-all font-mono text-xs text-ink-3">{p.razorpayPaymentId}</span>}
                  </Detail>
                ))}
              </dl>
            </section>
          )}
          <section aria-label="Timeline">
            <h3 className="mb-2 text-sm font-semibold text-ink">Timeline</h3>
            <ol className="ml-2 space-y-3 border-l border-line pl-5">
              {d.timeline.map((t, i) => (
                <li key={i} className="text-sm"><p className="font-medium text-ink">{t.label}</p><p className="text-xs text-ink-3">{formatDateTime(t.at)}</p></li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </Modal>
  );
}

function InvoicesTab() {
  const [status, setStatus] = useState('all');
  const [method, setMethod] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [viewId, setViewId] = useState(null);
  const list = useServerList(getInvoices, { status, method, from: range.from, to: range.to });
  const sum = list.body?.summary;

  const columns = [
    { key: 'no', header: 'Invoice', primary: true, accessor: (i) => i.invoiceNumber, render: (i) => <span className="font-medium text-ink">{i.invoiceNumber}</span> },
    { key: 'provider', header: 'Provider', accessor: (i) => partyName(i.providerId) },
    { key: 'seeker', header: 'Customer', accessor: (i) => i.seekerId?.name },
    { key: 'date', header: 'Date', accessor: (i) => new Date(i.createdAt).getTime(), render: (i) => formatDateTime(i.createdAt), csv: (i) => formatDateTime(i.createdAt) },
    { key: 'method', header: 'Method', accessor: (i) => titleCase(i.paymentMethod) },
    { key: 'total', header: 'Total', align: 'right', accessor: (i) => i.grandTotal || 0, render: (i) => formatCurrency(i.grandTotal), csv: (i) => i.grandTotal || 0 },
    { key: 'fee', header: 'Platform fee', align: 'right', defaultHidden: true, accessor: (i) => i.platformFee || 0, render: (i) => formatCurrency(i.platformFee), csv: (i) => i.platformFee || 0 },
    { key: 'status', header: 'Status', accessor: (i) => i.paymentStatus, render: (i) => <StatusBadge status={i.paymentStatus} /> },
  ];

  return (
    <div className="space-y-4">
      <section aria-label="Invoice totals" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Matching invoices" value={list.total} loading={list.loading && !list.body} hint="All pages, current filters" />
        <StatCard label="Invoiced value" value={formatCurrency(sum?.gross)} loading={list.loading && !list.body} hint="All pages, current filters" />
        <StatCard label="Platform fees" value={formatCurrency(sum?.platformFees)} loading={list.loading && !list.body} hint="All pages, current filters" />
      </section>
      <DataTable
        caption="Invoices"
        columns={columns}
        {...list.tableProps}
        searchPlaceholder="Search invoice number"
        exportName="invoices"
        rowActions={(i) => [{ label: 'View details', icon: Eye, onClick: () => setViewId(i._id) }]}
        onRowClick={(i) => setViewId(i._id)}
        emptyIcon={Receipt}
        emptyTitle="No invoices"
        emptyDescription="No invoices match these filters."
        filters={
          <>
            <FilterSelect label="Payment status" value={status} onChange={setStatus}
              options={[{ value: 'all', label: 'All statuses' }, ...['pending', 'paid', 'failed', 'refunded'].map((s) => ({ value: s, label: titleCase(s) }))]} />
            <FilterSelect label="Method" value={method} onChange={setMethod}
              options={[{ value: 'all', label: 'All methods' }, { value: 'online', label: 'Online' }, { value: 'cash', label: 'Cash' }]} />
            <DateRange value={range} onChange={setRange} label="Invoice date" />
          </>
        }
      />
      <InvoiceDetail id={viewId} onClose={() => setViewId(null)} />
    </div>
  );
}

/* ------------------------------ Payments / refunds ------------------------------ */

function PaymentsTab({ refundsOnly }) {
  const [type, setType] = useState('all');
  const [status, setStatus] = useState(refundsOnly ? 'success' : 'all');
  const [refund, setRefund] = useState(refundsOnly ? 'required' : 'all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const list = useServerList(getPayments, { type, status, refund, from: range.from, to: range.to });

  const doRefund = async (note) => {
    try {
      const res = await refundPayment(confirm._id, note);
      toast.success(res.data.data?.alreadyRefunded ? 'Already refunded' : 'Refund initiated');
      setConfirm(null);
      setSelected(null);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
      list.reload();
    }
  };

  const columns = [
    { key: 'id', header: 'Payment', primary: true, accessor: (p) => p.razorpayPaymentId || `PAY-${String(p._id).slice(-6).toUpperCase()}`,
      render: (p) => <span className="font-medium text-ink">{p.razorpayPaymentId || `PAY-${String(p._id).slice(-6).toUpperCase()}`}</span> },
    { key: 'type', header: 'Type', accessor: (p) => titleCase(p.type) },
    { key: 'user', header: 'Payer', accessor: (p) => p.userId?.email },
    { key: 'date', header: 'Date', accessor: (p) => new Date(p.createdAt).getTime(), render: (p) => formatDateTime(p.createdAt), csv: (p) => formatDateTime(p.createdAt) },
    { key: 'amount', header: 'Amount', align: 'right', accessor: (p) => p.amount || 0, render: (p) => formatCurrency(p.amount), csv: (p) => p.amount || 0 },
    { key: 'status', header: 'Status', accessor: (p) => p.status, render: (p) => <StatusBadge status={p.status} /> },
    { key: 'refund', header: 'Refund', accessor: (p) => refundState(p) || '', render: (p) => (refundState(p) ? <StatusBadge status={refundState(p)} tone={p.refundStatus === 'refunded' ? 'neutral' : 'warning'}>{titleCase(refundState(p))}</StatusBadge> : <span className="text-ink-3">-</span>) },
  ];

  const canRefund = (p) => p.status === 'success' && p.refundRequired && p.refundStatus !== 'refunded' && p.refundStatus !== 'processing';
  const sum = list.body?.summary;

  return (
    <div className="space-y-4">
      <section aria-label="Payment totals" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCard label={refundsOnly ? 'Payments awaiting refund' : 'Matching payments'} value={list.total} loading={list.loading && !list.body} />
        <StatCard label="Captured amount" value={formatCurrency(sum?.captured)} loading={list.loading && !list.body} hint="Successful payments, current filters" />
      </section>
      <DataTable
        caption={refundsOnly ? 'Payments that need a refund' : 'Payments'}
        columns={columns}
        {...list.tableProps}
        searchPlaceholder="Search Razorpay payment or order ID"
        exportName={refundsOnly ? 'refunds' : 'payments'}
        rowActions={(p) => [
          { label: 'View details', icon: Eye, onClick: () => setSelected(p) },
          { label: 'Refund', icon: Undo2, tone: 'danger', onClick: () => setConfirm(p), hidden: !canRefund(p) },
        ]}
        onRowClick={setSelected}
        emptyIcon={Receipt}
        emptyTitle={refundsOnly ? 'No refunds due' : 'No payments'}
        emptyDescription={refundsOnly ? 'Duplicate or unappliable payments appear here.' : 'No payments match these filters.'}
        filters={
          <>
            <FilterSelect label="Type" value={type} onChange={setType}
              options={[{ value: 'all', label: 'All types' }, ...['booking', 'invoice', 'wallet_topup', 'subscription'].map((s) => ({ value: s, label: titleCase(s) }))]} />
            {!refundsOnly && (
              <>
                <FilterSelect label="Status" value={status} onChange={setStatus}
                  options={[{ value: 'all', label: 'All statuses' }, ...['success', 'pending', 'failed'].map((s) => ({ value: s, label: titleCase(s) }))]} />
                <FilterSelect label="Refund" value={refund} onChange={setRefund}
                  options={[{ value: 'all', label: 'Any' }, { value: 'required', label: 'Refund required' }, { value: 'refunded', label: 'Refunded' }]} />
              </>
            )}
            <DateRange value={range} onChange={setRange} label="Payment date" />
          </>
        }
      />

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `Payment ${formatCurrency(selected.amount)}` : ''} description={selected ? formatDateTime(selected.createdAt) : ''}
        footer={selected && canRefund(selected) ? <Button variant="danger" onClick={() => setConfirm(selected)}>Refund payment</Button> : undefined}>
        {selected && (
          <dl>
            <Detail label="Type">{titleCase(selected.type)}{selected.plan ? ` - ${selected.plan}` : ''}</Detail>
            <Detail label="Status"><StatusBadge status={selected.status} /></Detail>
            <Detail label="Payer">{selected.userId?.email}{selected.userId?.phone ? ` (${selected.userId.phone})` : ''}</Detail>
            <Detail label="Razorpay payment"><span className="select-all font-mono text-xs">{selected.razorpayPaymentId}</span></Detail>
            <Detail label="Razorpay order"><span className="select-all font-mono text-xs">{selected.razorpayOrderId}</span></Detail>
            {selected.cardLast4 && <Detail label="Card">{selected.cardType} ····{selected.cardLast4}</Detail>}
            {selected.bookingId && <Detail label="Booking"><span className="select-all font-mono text-xs">{String(selected.bookingId)}</span></Detail>}
            {selected.invoiceId && <Detail label="Invoice"><span className="select-all font-mono text-xs">{String(selected.invoiceId)}</span></Detail>}
            {refundState(selected) && <Detail label="Refund"><StatusBadge status={refundState(selected)} tone={selected.refundStatus === 'refunded' ? 'neutral' : 'warning'}>{titleCase(refundState(selected))}</StatusBadge></Detail>}
            {selected.refundReason && <Detail label="Refund reason">{selected.refundReason}</Detail>}
            {selected.refundId && <Detail label="Refund ID"><span className="select-all font-mono text-xs">{selected.refundId}</span></Detail>}
            {selected.refundError && <Detail label="Last refund error">{selected.refundError}</Detail>}
          </dl>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Refund this payment?"
        description={confirm ? `The full ${formatCurrency(confirm.amount)} is returned to the payer through Razorpay. The payer is notified.` : ''}
        confirmLabel="Refund"
        tone="danger"
        reasonLabel="Note (optional)"
        onConfirm={doRefund}
      />
    </div>
  );
}

export default function Payments() {
  const [tab, setTab] = useState('invoices');
  return (
    <div className="space-y-4">
      <PageHeader title="Payments" description="Invoices, gateway payments and refunds across the marketplace." />
      <Tabs tabs={TABS} value={tab} onChange={setTab} aria-label="Payment sections" />
      {tab === 'invoices' && <InvoicesTab />}
      {tab === 'payments' && <PaymentsTab key="all" />}
      {tab === 'refunds' && <PaymentsTab key="refunds" refundsOnly />}
    </div>
  );
}
