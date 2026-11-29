import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck, CheckCircle2, IndianRupee, ShieldCheck, UserRound, Users, Wrench } from 'lucide-react';
import { Badge, Button, Card, EmptyState, PageHeader, Skeleton, StatCard } from '../components/ui';
import { TrendChart, DonutChart } from '../components/charts';
import { useAsync } from '../hooks/useData';
import { getDashboardStats } from '../services/api';
import { formatCompact, formatCurrency, formatNumber, timeAgo, titleCase } from '../lib/format';
import { monthName } from '../lib/series';

const ACTIVITY = {
  booking: { label: 'Booking', tone: 'brand', to: '/admin/bookings' },
  signup: { label: 'Sign-up', tone: 'success', to: '/admin/users/seekers' },
  verification: { label: 'Verification', tone: 'warning', to: '/admin/verification' },
  support: { label: 'Support', tone: 'warning', to: '/admin/support' },
  contact: { label: 'Contact', tone: 'neutral', to: '/admin/contacts' },
};

const monthLabel = (m) => `${monthName(m.month)}${m.month === 1 ? ` ${String(m.year).slice(2)}` : ''}`;

function Panel({ title, action, children, className }) {
  return (
    <Card padding="none" className={className}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="text-h3 font-semibold text-ink">{title}</h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </Card>
  );
}

export default function Dashboard() {
  // One request powers the whole page (server caches it for 60s).
  const stats = useAsync(async () => (await getDashboardStats()).data.data, []);
  const s = stats.data || {};
  const c = s.counts || {};

  const revenueSeries = useMemo(
    () => (s.revenueByMonth || []).map((m) => ({ label: monthLabel(m), bookings: m.bookings || 0, subscriptions: m.subscriptions || 0 })),
    [s.revenueByMonth]
  );
  const growthSeries = useMemo(
    () => (s.userGrowthByMonth || []).map((m) => ({ label: monthLabel(m), seekers: m.seekers || 0, providers: m.providers || 0 })),
    [s.userGrowthByMonth]
  );
  const statusSplit = useMemo(
    () => Object.entries(s.bookingsByStatus || {}).filter(([, v]) => v > 0).map(([name, value]) => ({ name: titleCase(name), value })),
    [s.bookingsByStatus]
  );
  const planMix = useMemo(() => (s.planMix || []).filter((p) => p.name && p.value > 0), [s.planMix]);
  const activity = s.recentActivity || [];
  const queue = s.pendingVerificationQueue || [];

  const pendingCount = c.pendingVerifications ?? 0;
  const reportCount = c.openReports ?? 0;
  const loading = stats.loading && !stats.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard"
        description="Marketplace health at a glance."
        actions={
          <>
            {reportCount > 0 && (
              <Button as={Link} to="/admin/reports" variant="soft" size="sm" iconRight={<ArrowRight size={15} />}>
                {reportCount} open {reportCount === 1 ? 'report' : 'reports'}
              </Button>
            )}
            {pendingCount > 0 && (
              <Button as={Link} to="/admin/verification" variant="soft" size="sm" iconRight={<ArrowRight size={15} />}>
                {pendingCount} pending {pendingCount === 1 ? 'verification' : 'verifications'}
              </Button>
            )}
          </>
        }
      />

      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Users" value={formatNumber(c.users?.total)} icon={Users} loading={loading} />
        <StatCard label="Providers" value={formatNumber(c.providers?.total)} icon={Wrench} loading={loading} />
        <StatCard label="Seekers" value={formatNumber(c.users?.seekers)} icon={UserRound} loading={loading} />
        <StatCard label="Bookings" value={formatNumber(c.bookings?.total)} icon={CalendarCheck} loading={loading} />
        <StatCard label="Completed" value={formatNumber(c.bookings?.completed)} icon={CheckCircle2} loading={loading}
          hint={c.bookings?.total ? `${Math.round((c.bookings.completed / c.bookings.total) * 100)}% of bookings` : undefined} />
        <StatCard label="Platform revenue" value={formatCurrency(s.revenue?.total)}
          icon={IndianRupee} loading={loading} hint="Fees + subscriptions" />
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Revenue, last 12 months" className="xl:col-span-2"
          action={<Link to="/admin/revenue" className="text-sm font-medium text-brand hover:underline">Details</Link>}>
          <TrendChart kind="bar" stacked loading={loading} data={revenueSeries}
            series={[{ key: 'bookings', name: 'Booking fees' }, { key: 'subscriptions', name: 'Subscriptions' }]}
            valueFormatter={(v) => `₹${formatCompact(v)}`} />
        </Panel>
        <Panel title="Bookings by status">
          <DonutChart loading={loading} data={statusSplit} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="User growth, last 12 months">
          <TrendChart loading={loading} data={growthSeries}
            series={[{ key: 'seekers', name: 'Seekers' }, { key: 'providers', name: 'Providers' }]} />
        </Panel>
        <Panel title="Active plans">
          <DonutChart loading={loading} data={planMix} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Recent activity" className="lg:col-span-2">
          {loading ? (
            <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />)}</div>
          ) : activity.length === 0 ? (
            <EmptyState title="No activity yet" description="Bookings, sign-ups and verification submissions will appear here." className="py-6" />
          ) : (
            <ul className="divide-y divide-line">
              {activity.map((a) => {
                const meta = ACTIVITY[a.type] || ACTIVITY.booking;
                return (
                  <li key={`${a.type}-${a.id}`}>
                    <Link to={meta.to} className="flex items-center gap-3 py-2.5 text-sm hover:text-brand">
                      <Badge tone={meta.tone} className="w-24 shrink-0 justify-center">{meta.label}</Badge>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-ink">{a.title}</span>
                        {a.detail && <span className="block truncate text-xs text-ink-3">{a.detail}</span>}
                      </span>
                      <time className="shrink-0 text-xs text-ink-3" dateTime={new Date(a.at).toISOString()}>{timeAgo(a.at)}</time>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Verification queue"
          action={<Link to="/admin/verification" className="text-sm font-medium text-brand hover:underline">Review all</Link>}>
          {loading ? (
            <Skeleton lines={4} />
          ) : queue.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="Queue is clear" description="No providers are waiting for review." className="py-6" />
          ) : (
            <ul className="divide-y divide-line">
              {queue.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{v.provider?.businessName || v.provider?.name || 'Provider'}</p>
                    <p className="truncate text-xs text-ink-3">{v.provider?.email || '-'} - {Array.isArray(v.documents) ? v.documents.length : v.documents ?? 0} docs</p>
                  </div>
                  <time className="shrink-0 text-xs text-ink-3">{timeAgo(v.submittedAt)}</time>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
