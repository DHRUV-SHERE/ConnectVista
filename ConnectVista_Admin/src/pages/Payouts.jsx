import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Eye, Landmark, X } from 'lucide-react';
import { Button, Modal, PageHeader, Skeleton, StatCard } from '../components/ui';
import ConfirmDialog from '../components/ConfirmDialog';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import { useServerList } from '../hooks/useServerList';
import { getErrorMessage, getPayout, getPayouts, updatePayout } from '../services/api';
import { EMPTY_RANGE, formatCurrency, formatDateTime } from '../lib/format';

const STATUSES = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Approved (processing)' },
  { value: 'completed', label: 'Paid' },
  { value: 'failed', label: 'Rejected' },
];
const LABEL = { pending: 'Pending', processing: 'Approved', completed: 'Paid', failed: 'Rejected' };
const providerName = (p) => p.providerId?.businessName || p.providerId?.name || 'Unknown provider';

function Detail({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 break-words text-right text-ink">{children ?? '-'}</dd>
    </div>
  );
}

const canAct = (p) => p.status === 'pending' || p.status === 'processing';

export default function Payouts() {
  const [status, setStatus] = useState('pending');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState({ id: null, data: null, error: false });
  const [action, setAction] = useState(null); // { kind: 'approve'|'paid'|'reject', payout }

  const list = useServerList(getPayouts, { status, from: range.from, to: range.to });
  const summary = list.body?.summary || {};

  const loadDetail = useCallback(async (id) => {
    try {
      const res = await getPayout(id);
      setDetail({ id, data: res.data.data, error: false });
    } catch {
      setDetail({ id, data: null, error: true });
    }
  }, []);
  useEffect(() => { if (selected) loadDetail(selected._id); }, [selected, loadDetail]);

  const d = detail.id === selected?._id ? detail : { data: null, error: false };
  const current = d.data || selected;

  const run = async (payout, body, okMsg) => {
    try {
      await updatePayout(payout._id, body);
      toast.success(okMsg);
      setAction(null);
      setSelected(null);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const columns = [
    { key: 'provider', header: 'Provider', primary: true, accessor: providerName, render: (p) => <span className="font-medium text-ink">{providerName(p)}</span> },
    { key: 'amount', header: 'Amount', align: 'right', accessor: (p) => p.amount || 0, render: (p) => formatCurrency(p.amount), csv: (p) => p.amount || 0 },
    { key: 'bank', header: 'Bank', defaultHidden: true, accessor: (p) => p.bankDetails?.bankName },
    { key: 'requested', header: 'Requested', accessor: (p) => new Date(p.createdAt).getTime(), render: (p) => formatDateTime(p.createdAt), csv: (p) => formatDateTime(p.createdAt) },
    { key: 'ref', header: 'Reference', defaultHidden: true, accessor: (p) => p.transactionReference },
    { key: 'status', header: 'Status', accessor: (p) => p.status, render: (p) => <StatusBadge status={p.status}>{LABEL[p.status]}</StatusBadge> },
  ];

  const stat = (key) => summary[key] || { count: 0, amount: 0 };

  return (
    <div className="space-y-4">
      <PageHeader title="Payouts" description="Provider withdrawal requests. Approve, mark as paid with the bank reference, or reject with a reason (the amount returns to the provider)." />

      <section aria-label="Payout totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Pending" value={formatCurrency(stat('pending').amount)} hint={`${stat('pending').count} request(s)`} loading={list.loading && !list.body} />
        <StatCard label="Approved" value={formatCurrency(stat('processing').amount)} hint={`${stat('processing').count} request(s)`} loading={list.loading && !list.body} />
        <StatCard label="Paid" value={formatCurrency(stat('completed').amount)} hint={`${stat('completed').count} request(s)`} loading={list.loading && !list.body} />
        <StatCard label="Rejected" value={formatCurrency(stat('failed').amount)} hint={`${stat('failed').count} request(s)`} loading={list.loading && !list.body} />
      </section>

      <DataTable
        caption="Payout requests"
        columns={columns}
        {...list.tableProps}
        searchable={false}
        exportName="payouts"
        rowActions={(p) => [
          { label: 'View details', icon: Eye, onClick: () => setSelected(p) },
          { label: 'Approve', icon: Check, onClick: () => setAction({ kind: 'approve', payout: p }), hidden: p.status !== 'pending' },
          { label: 'Mark as paid', icon: Landmark, onClick: () => setAction({ kind: 'paid', payout: p }), hidden: !canAct(p) },
          { label: 'Reject', icon: X, tone: 'danger', onClick: () => setAction({ kind: 'reject', payout: p }), hidden: !canAct(p) },
        ]}
        onRowClick={setSelected}
        emptyIcon={Landmark}
        emptyTitle="No payout requests"
        emptyDescription="Provider withdrawal requests will show up here."
        filters={
          <>
            <FilterSelect label="Status" value={status} onChange={setStatus} options={STATUSES} />
            <DateRange value={range} onChange={setRange} label="Requested between" />
          </>
        }
      />

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={current ? `Payout of ${formatCurrency(current.amount)}` : ''}
        description={current ? providerName(current) : ''}
        footer={current && canAct(current) ? (
          <>
            <Button variant="secondary" onClick={() => setAction({ kind: 'reject', payout: current })}>Reject</Button>
            {current.status === 'pending' && <Button variant="secondary" onClick={() => setAction({ kind: 'approve', payout: current })}>Approve</Button>}
            <Button onClick={() => setAction({ kind: 'paid', payout: current })}>Mark as paid</Button>
          </>
        ) : undefined}
      >
        {current && (
          <div className="space-y-4">
            <dl>
              <Detail label="Status"><StatusBadge status={current.status}>{LABEL[current.status]}</StatusBadge></Detail>
              <Detail label="Requested">{formatDateTime(current.createdAt)}</Detail>
              {current.processedAt && <Detail label="Processed">{formatDateTime(current.processedAt)}</Detail>}
              {current.processedBy?.email && <Detail label="Processed by">{current.processedBy.email}</Detail>}
              {current.transactionReference && <Detail label="Bank reference"><span className="select-all font-mono text-xs">{current.transactionReference}</span></Detail>}
              {current.remarks && <Detail label={current.status === 'failed' ? 'Rejection reason' : 'Note'}>{current.remarks}</Detail>}
              {current.status === 'failed' && <Detail label="Funds returned">{current.fundsReturned ? 'Yes, to provider earnings' : 'Not yet'}</Detail>}
            </dl>

            <section aria-label="Bank details snapshot">
              <h3 className="mb-1 text-sm font-semibold text-ink">Pay to (as requested)</h3>
              <dl>
                <Detail label="Account holder">{current.bankDetails?.accountHolder}</Detail>
                <Detail label="Bank">{current.bankDetails?.bankName}</Detail>
                <Detail label="Account number"><span className="select-all font-mono text-xs">{current.bankDetails?.accountNumber}</span></Detail>
                <Detail label="IFSC"><span className="select-all font-mono text-xs">{current.bankDetails?.ifscCode}</span></Detail>
              </dl>
            </section>

            <section aria-label="Provider wallet">
              <h3 className="mb-1 text-sm font-semibold text-ink">Provider wallet now</h3>
              {d.error ? <p role="alert" className="text-sm text-danger">Could not load wallet details.</p> : !d.data ? <Skeleton lines={3} /> : (
                <dl>
                  <Detail label="Prepaid balance">{formatCurrency(d.data.providerId?.walletBalance)}</Detail>
                  <Detail label="Pending earnings">{formatCurrency(d.data.providerId?.pendingEarnings)}</Detail>
                  <Detail label="Lifetime earnings">{formatCurrency(d.data.providerId?.totalEarnings)}</Detail>
                  <Detail label="Phone">{d.data.providerId?.phone}</Detail>
                </dl>
              )}
            </section>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={action?.kind === 'approve'}
        onClose={() => setAction(null)}
        title="Approve payout?"
        description={action ? `${providerName(action.payout)} will be told the ${formatCurrency(action.payout.amount)} payout is being processed.` : ''}
        confirmLabel="Approve"
        onConfirm={() => run(action.payout, { status: 'processing' }, 'Payout approved')}
      />
      <ConfirmDialog
        open={action?.kind === 'paid'}
        onClose={() => setAction(null)}
        title="Mark payout as paid"
        description={action ? `Confirm you have transferred ${formatCurrency(action.payout.amount)} to ${providerName(action.payout)}. This is final.` : ''}
        confirmLabel="Mark as paid"
        reasonLabel="Bank transaction / UTR reference"
        reasonRequired
        onConfirm={(ref) => run(action.payout, { status: 'completed', transactionReference: ref }, 'Payout marked as paid')}
      />
      <ConfirmDialog
        open={action?.kind === 'reject'}
        onClose={() => setAction(null)}
        title="Reject payout?"
        description={action ? `The ${formatCurrency(action.payout.amount)} goes back to the provider's pending earnings and they are notified with your reason.` : ''}
        confirmLabel="Reject payout"
        tone="danger"
        reasonLabel="Reason shown to the provider"
        reasonRequired
        onConfirm={(reason) => run(action.payout, { status: 'failed', note: reason }, 'Payout rejected and funds returned')}
      />
    </div>
  );
}
