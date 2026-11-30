import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarCheck, CheckCircle2, CreditCard, Flag, IndianRupee, Landmark, LifeBuoy, ListPlus, MessageSquare, ShieldCheck, UserRound, Users, Wrench } from 'lucide-react';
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
  const attention = [
    { label: 'Pending verifications', value: c.pendingVerifications, icon: ShieldCheck, to: '/admin/verification' },
    { label: 'Payout requests', value: c.pendingPayouts, icon: Landmark, to: '/admin/payouts' },
    { label: 'Refunds required', value: c.refundRequired, icon: AlertTriangle, to: '/admin/payments' },
    { label: 'Open support requests', value: c.openSupportTickets, icon: LifeBuoy, to: '/admin/support' },
    { label: 'Open reports', value: c.openReports, icon: Flag, to: '/admin/reports' },
    { label: 'Unanswered contacts', value: c.pendingContacts, icon: MessageSquare, to: '/admin/contacts' },
    { label: 'Service requests', value: c.pendingServiceRequests, icon: ListPlus, to: '/admin/service-requests' },
    { label: 'Active subscriptions', value: c.activeSubscriptions, icon: CreditCard, to: '/admin/subscriptions', neutral: true },
  ];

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

      {stats.error && !stats.data && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-card border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          <span className="min-w-0 flex-1">Could not load dashboard figures. {stats.error}</span>
          <Button size="xs" variant="secondary" onClick={stats.reload}>Retry</Button>
        </div>
      )}

      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Users" value={formatNumber(c.users?.total)} icon={Users} loading={loading} to="/admin/users/seekers" hint={c.users?.inactive ? `${formatNumber(c.users.inactive)} suspended` : undefined} />
        <StatCard label="Providers" value={formatNumber(c.providers?.total)} icon={Wrench} loading={loading} to="/admin/users/providers" hint={c.providers?.verified != null ? `${formatNumber(c.providers.verified)} verified` : undefined} />
        <StatCard label="Seekers" value={formatNumber(c.users?.seekers)} icon={UserRound} loading={loading} to="/admin/users/seekers" />
        <StatCard label="Bookings" value={formatNumber(c.bookings?.total)} icon={CalendarCheck} loading={loading} to="/admin/bookings" hint={`${formatNumber(c.bookings?.today)} today`} />
        <StatCard label="Completed" value={formatNumber(c.bookings?.completed)} icon={CheckCircle2} loading={loading} to="/admin/bookings"
          hint={c.bookings?.total ? `${Math.round((c.bookings.completed / c.bookings.total) * 100)}% of bookings` : undefined} />
        <StatCard label="Platform revenue" value={formatCurrency(s.revenue?.total)}
          icon={IndianRupee} loading={loading} to="/admin/revenue" hint="Fees + subscriptions" />
      </section>

      <Panel title="Needs attention">
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {attention.map((a) => {
            const n = a.value ?? 0;
            return (
              <li key={a.label}>
                <Link to={a.to} className="flex items-center gap-3 rounded-control border border-line px-3 py-2.5 text-sm hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/20">
                  <a.icon size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
                  <span className="min-w-0 flex-1 truncate text-ink">{a.label}</span>
                  {loading ? <Skeleton className="h-5 w-6" /> : (
                    <span className={`tnum rounded-full px-2 py-0.5 text-xs font-semibold ${n > 0 && !a.neutral ? 'bg-warning-soft text-warning' : 'bg-surface-2 text-ink-2'}`}>{formatNumber(n)}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </Panel>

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
                <li key={v.id}>
                  <Link to="/admin/verification" className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-brand">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{v.provider?.businessName || v.provider?.name || 'Provider'}</span>
                      <span className="block truncate text-xs text-ink-3">{v.provider?.email || '-'} - {Array.isArray(v.documents) ? v.documents.length : v.documents ?? 0} docs</span>
                    </span>
                    <time className="shrink-0 text-xs text-ink-3">{timeAgo(v.submittedAt)}</time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
