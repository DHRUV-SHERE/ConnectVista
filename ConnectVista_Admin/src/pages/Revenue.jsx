import { useMemo, useState } from 'react';
import { IndianRupee, Receipt, Wallet } from 'lucide-react';
import { Card, EmptyState, PageHeader, Skeleton, StatCard } from '../components/ui';
import { DonutChart, TrendChart } from '../components/charts';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import { EMPTY_RANGE } from '../lib/format';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import { useAsync } from '../hooks/useData';
import { getRevenue } from '../services/api';
import { formatCompact, formatCurrency, formatDate, titleCase } from '../lib/format';
import { monthName } from '../lib/series';

const PERIODS = [
  { value: '7days', label: 'Last 7 days' },
  { value: '30days', label: 'Last 30 days' },
  { value: '6months', label: 'Last 6 months' },
  { value: '12months', label: 'Last 12 months' },
];

export default function Revenue() {
  const [period, setPeriod] = useState('6months');
  const [type, setType] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);

  // from/to (when set) override the period on the server; totals, chart and transactions all follow.
  const custom = !!(range.from || range.to);
  const res = useAsync(
    async () => (await getRevenue({ period, from: range.from || undefined, to: range.to || undefined })).data.data,
    [period, range.from, range.to]
  );
  const d = res.data || {};

  const daily = (d.dailyRevenue || []);
  const useDaily = daily.length > 1;
  const series = useMemo(() => {
    if (useDaily) {
      return daily.map((r) => ({ label: formatDate(r.date).replace(/,? \d{4}$/, ''), bookings: r.bookings || 0, subscriptions: r.subscriptions || 0 }));
    }
    return (d.monthlyRevenue || []).map((m) => ({
      label: `${monthName(m.month ?? m._id)}${(m.month ?? m._id) === 1 && m.year ? ` ${String(m.year).slice(2)}` : ''}`,
      bookings: m.bookings || 0,
      subscriptions: m.subscriptions || 0,
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.monthlyRevenue, d.dailyRevenue]);

  const plans = useMemo(() => (d.planDistribution || []).filter((p) => p.name).map((p) => ({ name: p.name, value: p.value })), [d.planDistribution]);

  const tx = useMemo(
    () => (d.recentTransactions || []).filter((t) => type === 'all' || t.type === type),
    [d.recentTransactions, type]
  );

  const columns = [
    { key: 'ref', header: 'Reference', primary: true, accessor: (t) => t.paymentDetails?.transactionId || `TX-${String(t._id).slice(-6).toUpperCase()}`,
      render: (t) => <span className="font-medium text-ink">{t.paymentDetails?.transactionId || `TX-${String(t._id).slice(-6).toUpperCase()}`}</span> },
    { key: 'type', header: 'Type', accessor: (t) => titleCase(t.type) + (t.plan ? ` - ${t.plan}` : '') },
    { key: 'provider', header: 'Provider', accessor: (t) => t.providerId?.businessName },
    { key: 'amount', header: 'Amount', align: 'right', accessor: (t) => t.amount || 0, render: (t) => formatCurrency(t.amount), csv: (t) => t.amount || 0 },
    { key: 'date', header: 'Date', accessor: (t) => new Date(t.createdAt).getTime(), render: (t) => formatDate(t.createdAt), csv: (t) => formatDate(t.createdAt) },
    { key: 'status', header: 'Status', accessor: (t) => t.status, render: (t) => <StatusBadge status={t.status} /> },
  ];

  const total = (d.totalRevenue || 0) + (d.subscriptionRevenue || 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Revenue"
        description="Booking fees and subscription income."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect label="Period" value={period} onChange={setPeriod} options={PERIODS} />
            <DateRange value={range} onChange={setRange} label="Custom range (overrides period)" />
          </div>
        }
      />

      <section aria-label="Revenue totals" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Total revenue" value={formatCurrency(total)} icon={IndianRupee} loading={res.loading} hint={custom ? 'Custom range' : PERIODS.find((p) => p.value === period)?.label} />
        <StatCard label="Booking fees" value={formatCurrency(d.totalRevenue)} icon={Receipt} loading={res.loading} hint="Completed, paid bookings" />
        <StatCard label="Subscriptions" value={formatCurrency(d.subscriptionRevenue)} icon={Wallet} loading={res.loading} />
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card padding="none" className="xl:col-span-2">
          <div className="border-b border-line px-4 py-3"><h2 className="text-h3 font-semibold text-ink">{useDaily ? 'Daily revenue' : 'Monthly revenue'}</h2></div>
          <div className="p-4">
            <TrendChart kind="bar" stacked loading={res.loading} data={series}
              series={[{ key: 'bookings', name: 'Booking fees' }, { key: 'subscriptions', name: 'Subscriptions' }]}
              valueFormatter={(v) => `₹${formatCompact(v)}`} />
          </div>
        </Card>
        <Card padding="none">
          <div className="border-b border-line px-4 py-3"><h2 className="text-h3 font-semibold text-ink">Subscription plans</h2></div>
          <div className="p-4"><DonutChart loading={res.loading} data={plans} /></div>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <h2 className="mb-2 text-h3 font-semibold text-ink">Recent transactions</h2>
          <DataTable
            caption="Recent transactions"
            columns={columns}
            data={tx}
            loading={res.loading}
            rowKey="_id"
            searchPlaceholder="Search reference, provider, type"
            exportName="transactions"
            initialSort={{ key: 'date', dir: 'desc' }}
            emptyIcon={Receipt}
            emptyTitle="No transactions"
            emptyDescription="No transactions match these filters."
            filters={
              <>
                <FilterSelect label="Transaction type" value={type} onChange={setType}
                  options={[{ value: 'all', label: 'All types' }, { value: 'booking', label: 'Bookings' }, { value: 'subscription', label: 'Subscriptions' }]} />
              </>
            }
          />
        </div>

        <Card padding="none" className="self-start">
          <div className="border-b border-line px-4 py-3"><h2 className="text-h3 font-semibold text-ink">Top providers by earnings</h2></div>
          <div className="p-4">
            {res.loading ? <Skeleton lines={5} /> : (d.topProviders || []).length === 0 ? (
              <EmptyState title="No earnings yet" className="py-6" />
            ) : (
              <ol className="divide-y divide-line">
                {d.topProviders.map((p, i) => (
                  <li key={p._id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="tnum w-5 text-ink-3">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{p.businessName || p.name || 'Provider'}</p>
                      <p className="truncate text-xs text-ink-3">{p.userId?.email}</p>
                    </div>
                    <span className="tnum font-medium text-ink">{formatCurrency(p.totalEarnings)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
