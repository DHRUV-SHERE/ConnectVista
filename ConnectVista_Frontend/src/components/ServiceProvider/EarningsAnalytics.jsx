import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from 'react';
import { Download, AlertTriangle, BarChart3, IndianRupee, CheckCircle2, Repeat, Clock, Receipt } from 'lucide-react';
import { providerBookingsAPI } from '../../services/providerBookingsAPI';
import { Button, Card, Input, Skeleton, EmptyState, StatCard, Tabs } from '../ui';
import { inr, downloadCSV, dayKey, formatMinutes } from './providerUtils';

const RevenueChart = lazy(() => import('./RevenueChart'));

const PRESETS = [
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: 'custom', label: 'Custom' },
];
const MAX_DAYS = 366;

const toInput = (d) => dayKey(d);
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000) + 1;
const pickGranularity = (span) => (span > 180 ? 'month' : span > 62 ? 'week' : 'day');

const labelFor = (date, g) => {
  const d = new Date(`${date}T00:00:00`);
  return g === 'month'
    ? d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export default function EarningsAnalytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [preset, setPreset] = useState('30');
  const [from, setFrom] = useState(() => toInput(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(() => toInput(new Date()));

  const span = daysBetween(from, to);
  const rangeInvalid = !(span >= 1 && span <= MAX_DAYS);
  const granularity = pickGranularity(span);

  const load = useCallback(async () => {
    if (rangeInvalid) return;
    setLoading(true);
    setError('');
    try {
      const res = await providerBookingsAPI.analytics({ from, to, granularity });
      if (!res?.success) throw new Error('Could not load earnings');
      setData(res.data);
    } catch (e) {
      setError(e?.response?.data?.message || e?.message || 'Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [from, to, granularity, rangeInvalid]);

  useEffect(() => { load(); }, [load]);

  const choosePreset = (id) => {
    setPreset(id);
    if (id !== 'custom') {
      const days = Number(id);
      setFrom(toInput(new Date(Date.now() - (days - 1) * 86400000)));
      setTo(toInput(new Date()));
    }
  };

  const chart = useMemo(
    () => (data?.series || []).map((p) => ({ name: labelFor(p.date, data.range?.granularity || granularity), revenue: p.earnings || 0 })),
    [data, granularity]
  );
  const hasRevenue = chart.some((p) => p.revenue > 0);

  const exportCsv = () => {
    if (!data) return;
    const rows = [['Period start', 'Bookings', 'Completed', 'Net earnings (INR)', 'Gross (INR)', 'Platform fee (INR)']];
    data.series.forEach((p) => rows.push([p.date, p.bookings, p.completed, p.earnings, p.grossEarnings, p.platformFee]));
    rows.push(['Total', data.bookings?.total ?? '', data.bookings?.byStatus?.completed ?? '', data.earnings?.net ?? 0, data.earnings?.gross ?? 0, data.earnings?.platformFee ?? 0]);
    downloadCSV(`earnings_${from}_to_${to}.csv`, rows);
  };

  if (error && !loading) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Could not load earnings"
        description={error}
        action={<Button onClick={load}>Retry</Button>}
      />
    );
  }

  const e = data?.earnings;
  const rep = data?.repeatCustomers;
  const rt = data?.responseTime;

  return (
    <div className="flex flex-col gap-5">
      <Card padding="sm" className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-3">
          <Tabs variant="pill" aria-label="Date range" tabs={PRESETS} value={preset} onChange={choosePreset} />
          {preset === 'custom' && (
            <div className="grid max-w-md grid-cols-2 gap-3">
              <Input type="date" label="From" value={from} max={to} onChange={(ev) => setFrom(ev.target.value)} />
              <Input
                type="date"
                label="To"
                value={to}
                min={from}
                max={toInput(new Date())}
                onChange={(ev) => setTo(ev.target.value)}
                error={rangeInvalid ? `Choose a range of up to ${MAX_DAYS} days` : undefined}
              />
            </div>
          )}
        </div>
        <Button variant="secondary" iconLeft={<Download size={16} />} onClick={exportCsv} disabled={loading || !data}>
          Export CSV
        </Button>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard loading={loading} label="Net earnings" value={inr(e?.net)} icon={IndianRupee} hint={`Gross ${inr(e?.gross)} · fees ${inr(e?.platformFee)}`} />
        <StatCard loading={loading} label="Jobs completed" value={data?.bookings?.byStatus?.completed ?? 0} icon={CheckCircle2} hint={`Completion rate ${data?.rates?.completion ?? 0}%`} />
        <StatCard loading={loading} label="Average job value" value={inr(e?.paidInvoices ? Math.round(e.gross / e.paidInvoices) : 0)} icon={Receipt} hint={`${e?.paidInvoices ?? 0} paid invoices`} />
        <StatCard loading={loading} label="Repeat customers" value={`${rep?.rate ?? 0}%`} icon={Repeat} hint={`${rep?.repeatCustomers ?? 0} of ${rep?.customers ?? 0} customers`} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-4 text-h3 font-semibold text-ink">Net earnings over time</h2>
          {loading ? <Skeleton className="h-[280px] w-full" /> : !hasRevenue ? (
            <EmptyState icon={BarChart3} title="No paid invoices in this range" description="Pick a longer range to see more." className="border-0" />
          ) : (
            <Suspense fallback={<Skeleton className="h-[280px] w-full" />}><RevenueChart data={chart} /></Suspense>
          )}
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="mb-3 text-h3 font-semibold text-ink">Top services</h2>
            {loading ? <Skeleton className="h-32 w-full" /> : !data?.topServices?.length ? (
              <p className="text-sm text-ink-3">No paid services in this range.</p>
            ) : (
              <ol className="flex flex-col gap-2.5">
                {data.topServices.map((s) => (
                  <li key={s.name} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-ink">{s.name} <span className="text-ink-3">x{s.count}</span></span>
                    <span className="tnum shrink-0 font-semibold text-ink">{inr(s.revenue)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-control bg-brand-soft text-brand"><Clock size={18} aria-hidden="true" /></span>
            <div>
              <p className="text-sm font-medium text-ink-2">Average response time</p>
              {loading ? <Skeleton className="mt-1 h-6 w-20" /> : (
                <p className="tnum text-lg font-semibold text-ink">{formatMinutes(rt?.averageMinutes)}</p>
              )}
              <p className="text-xs text-ink-3">Acceptance {data?.rates?.acceptance ?? 0}% · cancellation {data?.rates?.cancellation ?? 0}%</p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
