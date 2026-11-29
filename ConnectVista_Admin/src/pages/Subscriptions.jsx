import { useMemo, useState } from 'react';
import DateRange from '../components/DateRange';
import FilterSelect from '../components/FilterSelect';
import { Tabs } from '../components/ui';
import { CreditCard, Eye, IndianRupee } from 'lucide-react';
import { Card, Modal, PageHeader, StatCard } from '../components/ui';
import { DonutChart } from '../components/charts';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import { useAsync } from '../hooks/useData';
import { useServerList } from '../hooks/useServerList';
import { getDashboardStats, getSubscriptions } from '../services/api';
import { EMPTY_RANGE, formatCurrency, formatDate, titleCase } from '../lib/format';

const providerName = (s) => s.providerId?.businessName || s.providerId?.name || 'Unknown provider';

function Detail({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 break-words text-right text-ink">{children ?? '-'}</dd>
    </div>
  );
}

export default function Subscriptions() {
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState('all');
  const [plan, setPlan] = useState('all');
  const [duration, setDuration] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);

  const list = useServerList(getSubscriptions, { status: tab, plan, duration, from: range.from, to: range.to });
  const counts = list.body?.counts || {};
  const stats = useAsync(async () => (await getDashboardStats()).data.data, [], { toastError: false });
  const planSplit = useMemo(() => (stats.data?.planMix || []).filter((p) => p.name && p.value > 0), [stats.data]);
  const activeCount = planSplit.reduce((n, p) => n + p.value, 0);

  const columns = [
    { key: 'provider', header: 'Provider', accessor: providerName, primary: true,
      render: (s) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{providerName(s)}</p>
          <p className="truncate text-xs text-ink-3">{s.providerId?.userId?.email || '-'}</p>
        </div>
      ) },
    { key: 'plan', header: 'Plan', accessor: (s) => s.plan },
    { key: 'duration', header: 'Billing', accessor: (s) => titleCase(s.duration) },
    { key: 'amount', header: 'Amount', align: 'right', accessor: (s) => s.amount || 0, render: (s) => formatCurrency(s.amount), csv: (s) => s.amount || 0 },
    { key: 'start', header: 'Started', accessor: (s) => new Date(s.startDate || s.createdAt).getTime(), render: (s) => formatDate(s.startDate || s.createdAt), csv: (s) => formatDate(s.startDate || s.createdAt) },
    { key: 'end', header: 'Ends', accessor: (s) => (s.endDate ? new Date(s.endDate).getTime() : null), render: (s) => formatDate(s.endDate), csv: (s) => formatDate(s.endDate) },
    { key: 'status', header: 'Status', accessor: (s) => s.status, render: (s) => <StatusBadge status={s.status} /> },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Subscriptions" description="Provider plans and payment history." />

      <Tabs
        value={tab}
        onChange={setTab}
        aria-label="Subscription status"
        tabs={[
          { id: 'all', label: 'All', count: (counts.active || 0) + (counts.cancelled || 0) + (counts.expired || 0) },
          ...['active', 'cancelled', 'expired'].map((s) => ({ id: s, label: titleCase(s), count: counts[s] ?? 0 })),
        ]}
      />

      <section aria-label="Subscription totals" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Subscription payments" value={formatCurrency(list.body?.totalRevenue)} icon={IndianRupee} loading={list.loading && !list.body} hint="All successful payments" />
        <StatCard label="Active subscriptions" value={activeCount} icon={CreditCard} loading={stats.loading && !stats.data} />
        <StatCard label="Total records" value={list.total} loading={list.loading && !list.body} />
      </section>

      <div className="grid gap-4 xl:grid-cols-4">
        <div className="xl:col-span-3">
          <DataTable
            caption="Subscriptions"
            columns={columns}
            {...list.tableProps}
            searchPlaceholder="Search provider"
            filters={
              <>
                <FilterSelect label="Plan" value={plan} onChange={setPlan}
                  options={[{ value: 'all', label: 'All plans' }, ...['Basic', 'Professional', 'Business', 'Enterprise'].map((p) => ({ value: p, label: p }))]} />
                <FilterSelect label="Billing" value={duration} onChange={setDuration}
                  options={[{ value: 'all', label: 'Any billing' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} />
                <DateRange value={range} onChange={setRange} label="Purchased" />
              </>
            }
            exportName="subscriptions"
            rowActions={(s) => [{ label: 'View details', icon: Eye, onClick: () => setSelected(s) }]}
            onRowClick={setSelected}
            emptyIcon={CreditCard}
            emptyTitle="No subscriptions"
            emptyDescription="Provider subscriptions will appear here."
          />
        </div>
        <Card padding="none" className="self-start">
          <div className="border-b border-line px-4 py-3"><h2 className="text-h3 font-semibold text-ink">Active plan mix</h2></div>
          <div className="p-4"><DonutChart loading={stats.loading} data={planSplit} /></div>
        </Card>
      </div>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? providerName(selected) : ''} description="Subscription details">
        {selected && (
          <dl>
            <Detail label="Plan">{selected.plan}</Detail>
            <Detail label="Billing">{titleCase(selected.duration)}</Detail>
            <Detail label="Amount">{formatCurrency(selected.amount)}</Detail>
            <Detail label="Status"><StatusBadge status={selected.status} /></Detail>
            <Detail label="Started">{formatDate(selected.startDate || selected.createdAt)}</Detail>
            <Detail label="Ends">{formatDate(selected.endDate)}</Detail>
            <Detail label="Auto renew">{selected.autoRenew ? 'Yes' : 'No'}</Detail>
            <Detail label="Transaction">{selected.paymentDetails?.transactionId}</Detail>
          </dl>
        )}
      </Modal>
    </div>
  );
}
