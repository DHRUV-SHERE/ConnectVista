import { useState, useMemo, useEffect, useCallback, useRef, lazy, Suspense, memo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Wrench, Calendar, Wallet, IndianRupee, RefreshCw, Search, ChevronRight, Star, MessageSquare,
  Headset, FileText, ShieldCheck, Inbox, AlertTriangle, ArrowRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { serviceAPI } from '../../services/serviceAPI';
import { providerBookingsAPI } from '../../services/providerBookingsAPI';
import { walletAPI } from '../../services/walletAPI';
import { useAuth } from '../../contexts/AuthContext';
import NeedSupportModal from '../../components/NeedSupportModal';
import { Button, Card, Badge, Select, Skeleton, EmptyState, PageHeader, StatCard } from '../../components/ui';
import { BOOKING_STATUS, inr } from '../../components/ServiceProvider/providerUtils';
import { formatTime, formatDate, contactOf } from '../../components/ServiceProvider/BookingsUtils';

// recharts is heavy: loaded only when this page renders charts
const PerformanceChart = lazy(() => import('../../components/ServiceProvider/PerformanceChart'));
const RevenueChart = lazy(() => import('../../components/ServiceProvider/RevenueChart'));

const ChartSkeleton = () => <Skeleton className="h-[280px] w-full" />;

const DAY = 86400000;
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Analytics query for the performance chart's range selector. */
function rangeParams(range) {
  const now = new Date();
  if (range === 'week') return { from: ymd(new Date(now.getTime() - 6 * DAY)), to: ymd(now), granularity: 'day' };
  if (range === 'month') return { from: ymd(new Date(now.getTime() - 27 * DAY)), to: ymd(now), granularity: 'week' };
  return { from: ymd(new Date(now.getFullYear(), now.getMonth() - 2, 1)), to: ymd(now), granularity: 'month' };
}
const REVENUE_PARAMS = () => {
  const now = new Date();
  return { from: ymd(new Date(now.getFullYear(), now.getMonth() - 5, 1)), to: ymd(now), granularity: 'month' };
};

const seriesLabel = (date, g) => {
  const d = new Date(`${date}T00:00:00`);
  if (g === 'month') return d.toLocaleDateString('en-IN', { month: 'short' });
  if (g === 'week') return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return d.toLocaleDateString('en-IN', { weekday: 'short' });
};

const parseChange = (s) => {
  const n = parseFloat(String(s || '').replace('%', ''));
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : undefined;
};

const StatusBadge = ({ status }) => {
  const c = BOOKING_STATUS[status] || { label: status || 'Unknown', tone: 'neutral' };
  return <Badge tone={c.tone} dot>{c.label}</Badge>;
};

const RecentRow = memo(function RecentRow({ s, onOpen }) {
  return (
    <tr className="border-t border-line transition-colors hover:bg-surface-2/60">
      <td className="py-3.5 pl-5 pr-3 font-medium text-ink">{s.customer}</td>
      <td className="px-3 py-3.5 text-ink-2">{s.service}</td>
      <td className="px-3 py-3.5 text-ink-2 tnum whitespace-nowrap">{s.date} · {s.time}</td>
      <td className="px-3 py-3.5"><StatusBadge status={s.status} /></td>
      <td className="tnum px-3 py-3.5 text-right font-semibold text-ink">{s.amount}</td>
      <td className="py-3.5 pl-1 pr-4 text-right">
        <Button size="sm" variant="ghost" onClick={onOpen} aria-label={`Open booking for ${s.customer}`}>
          <ChevronRight size={16} />
        </Button>
      </td>
    </tr>
  );
});

const RecentCard = memo(function RecentCard({ s, onOpen }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-2 border-t border-line px-4 py-3.5 text-left hover:bg-surface-2/60">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block truncate font-semibold text-ink">{s.customer}</span>
            <span className="block truncate text-sm text-ink-2">{s.service}</span>
          </span>
          <span className="tnum shrink-0 font-semibold text-ink">{s.amount}</span>
        </span>
        <span className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-3">
          <span className="tnum">{s.date} · {s.time}</span>
          <StatusBadge status={s.status} />
        </span>
      </button>
    </li>
  );
});

const todayKey = () => ymd(new Date());

/** Compact list used by "Today" and "Needs your response". */
function AgendaCard({ title, subtitle, items, loading, empty, to, cta, showDate }) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 p-4 sm:p-5">
        <div>
          <h2 className="text-h3 font-semibold text-ink">{title}</h2>
          <p className="text-sm text-ink-3">{subtitle}</p>
        </div>
        <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand hover:underline">
          {cta} <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {loading ? (
        <div className="flex flex-col gap-3 p-5 pt-0" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
      ) : items.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-ink-3">{empty}</p>
      ) : (
        <ul>
          {items.map((b) => (
            <li key={b._id} className="border-t border-line">
              <Link to="/service-provider/bookings" className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2/60 sm:px-5">
                <span className="tnum w-20 shrink-0 text-sm font-semibold text-ink">{showDate ? formatDate(b.bookingDate).replace(/^\w+, /, '').replace(/,? \d{4}$/, '') : formatTime(b.bookingTime)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{b.seekerId?.name || 'Customer'}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {showDate ? formatTime(b.bookingTime) : [b.serviceAddress?.city, contactOf(b.seekerId).phone].filter(Boolean).join(' · ') || 'Booking'}
                  </span>
                </span>
                <Badge tone={(BOOKING_STATUS[b.status] || {}).tone || 'neutral'} dot>{(BOOKING_STATUS[b.status] || {}).label || b.status}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const ACTIONS = [
  { icon: Calendar, label: 'Bookings', to: '/service-provider/bookings' },
  { icon: MessageSquare, label: 'Messages', to: '/service-provider/chat' },
  { icon: Star, label: 'Reviews', to: '/service-provider/reviews' },
  { icon: FileText, label: 'Invoices', to: '/service-provider/invoices' },
  { icon: Wallet, label: 'Earnings', to: '/service-provider/wallet' },
];

const ProviderDashboard = () => {
  const navigate = useNavigate();
  const { profile, user } = useAuth();
  const [timeRange, setTimeRange] = useState('week');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [dashboardStats, setDashboardStats] = useState(null);
  const [recent, setRecent] = useState([]);
  const [perfSeries, setPerfSeries] = useState(null);
  const [revSeries, setRevSeries] = useState(null);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [walletBalance, setWalletBalance] = useState(0);
  const [showSupport, setShowSupport] = useState(false);
  const [today, setToday] = useState(null);
  const [pendingReqs, setPendingReqs] = useState(null);
  const alive = useRef(true);

  const load = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      setError(false);
      const [statsRes, servicesRes, walletRes] = await Promise.all([
        serviceAPI.getProviderDashboardStats(),
        serviceAPI.getRecentServices(),
        walletAPI.getWalletDetails(),
      ]);
      if (!alive.current) return;
      if (statsRes.success) setDashboardStats(statsRes.data);
      if (servicesRes.success) setRecent(servicesRes.data);
      if (walletRes.success) setWalletBalance(walletRes.data.walletBalance);
    } catch (e) {
      console.error('Error fetching dashboard data:', e);
      if (alive.current) { setError(true); toast.error('Failed to load dashboard data'); }
    } finally {
      if (alive.current) { setLoading(false); setRefreshing(false); }
    }
  }, []);

  // revenue chart: analytics for the last 6 months, refreshed with the dashboard
  const loadRevenue = useCallback(async () => {
    try {
      const res = await providerBookingsAPI.analytics(REVENUE_PARAMS());
      if (alive.current && res?.success) setRevSeries(res.data.series || []);
    } catch { if (alive.current) setRevSeries([]); }
  }, []);

  // performance chart: analytics for the selected range
  const loadPerf = useCallback(async (range, isRefresh = false) => {
    if (!isRefresh) setChartsLoading(true);
    const params = rangeParams(range);
    try {
      const res = await providerBookingsAPI.analytics(params);
      if (alive.current && res?.success) {
        setPerfSeries((res.data.series || []).map((p) => ({
          name: seriesLabel(p.date, params.granularity),
          completed: p.completed || 0,
          booked: p.bookings || 0,
        })));
      }
    } catch { if (alive.current) setPerfSeries([]); }
    finally { if (alive.current) setChartsLoading(false); }
  }, []);

  useEffect(() => { loadPerf(timeRange); }, [timeRange, loadPerf]);
  useEffect(() => { loadRevenue(); }, [loadRevenue]);

  // agenda: today's jobs and requests waiting for a response
  const loadAgenda = useCallback(async () => {
    try {
      const k = todayKey();
      const [t, p] = await Promise.all([
        providerBookingsAPI.list({ from: k, to: k, limit: 20 }),
        providerBookingsAPI.list({ status: 'pending', limit: 5 }),
      ]);
      if (!alive.current) return;
      const openToday = (t?.data?.bookings || [])
        .filter((b) => ['accepted', 'confirmed', 'in-progress'].includes(b.status))
        .sort((a, b) => String(a.bookingTime).localeCompare(String(b.bookingTime)));
      setToday(openToday);
      setPendingReqs(p?.data?.bookings || []);
    } catch {
      if (alive.current) { setToday([]); setPendingReqs([]); }
    }
  }, []);
  useEffect(() => { loadAgenda(); }, [loadAgenda]);

  useEffect(() => {
    alive.current = true;
    load();
    return () => { alive.current = false; };
  }, [load]);

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput.trim().toLowerCase()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const stats = useMemo(() => {
    const s = dashboardStats;
    return [
      { label: 'Completed services', value: s?.totalServices?.value ?? 0, icon: Wrench, trend: parseChange(s?.totalServices?.change), hint: 'vs last month' },
      { label: 'Active bookings', value: s?.activeBookings?.value ?? 0, icon: Calendar, trend: parseChange(s?.activeBookings?.change), hint: 'vs last month' },
      { label: 'Wallet balance', value: inr(walletBalance), icon: Wallet, hint: walletBalance < 100 ? 'Low: top up to accept cash jobs' : 'Available for platform fees' },
      { label: 'Revenue this month', value: s?.monthlyRevenue?.value ?? '₹0', icon: IndianRupee, trend: parseChange(s?.monthlyRevenue?.change), hint: 'vs last month' },
    ];
  }, [dashboardStats, walletBalance]);

  const performance = perfSeries || [];
  const revenue = useMemo(() => (revSeries || []).map((p) => ({ name: seriesLabel(p.date, 'month'), revenue: p.earnings || 0 })), [revSeries]);
  const hasPerfData = performance.some((p) => p.booked > 0 || p.completed > 0);
  const hasRevenueData = revenue.some((p) => p.revenue > 0);

  const filtered = useMemo(
    () => recent.filter((s) =>
      (statusFilter === 'all' || s.status === statusFilter) &&
      (!searchQuery || `${s.customer} ${s.service}`.toLowerCase().includes(searchQuery))),
    [recent, searchQuery, statusFilter]
  );

  const goBookings = useCallback(() => navigate('/service-provider/bookings'), [navigate]);

  const firstName = (profile?.businessName || user?.name || '').split(' ')[0];
  const verified = !!profile?.isVerified;
  const pendingVerification = profile?.verificationStatus === 'pending';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : 'Dashboard'}
        description="Bookings, earnings and what needs your attention today."
        actions={
          <>
            <Button variant="secondary" size="sm" iconLeft={<Headset size={16} />} onClick={() => setShowSupport(true)}>Support</Button>
            <Button variant="secondary" size="sm" loading={refreshing} iconLeft={<RefreshCw size={16} />} onClick={() => { load(true); loadPerf(timeRange, true); loadRevenue(); loadAgenda(); }}>Refresh</Button>
          </>
        }
        className="mb-0!"
      />

      {!verified && profile && (
        <Card padding="sm" tone="brand" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldCheck size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            <div>
              <p className="font-semibold text-ink">{pendingVerification ? 'Your verification is under review' : 'Verify your business to build trust'}</p>
              <p className="text-sm text-ink-2">{pendingVerification ? 'We will notify you as soon as it is reviewed.' : 'Verified providers appear higher in search and win more bookings.'}</p>
            </div>
          </div>
          <Button as={Link} to="/service-provider/verify" size="sm" iconRight={<ArrowRight size={16} />}>
            {pendingVerification ? 'View status' : 'Start verification'}
          </Button>
        </Card>
      )}

      {error && !loading && (
        <Card padding="sm" className="flex items-center justify-between gap-3 border-danger/40">
          <p className="flex items-center gap-2 text-sm text-danger"><AlertTriangle size={16} aria-hidden="true" /> Some dashboard data could not be loaded.</p>
          <Button size="sm" variant="secondary" onClick={() => load()}>Retry</Button>
        </Card>
      )}

      <section aria-label="Key figures" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => <StatCard key={s.label} loading={loading} {...s} />)}
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Today and pending requests">
        <AgendaCard
          title="Today's schedule"
          subtitle="Accepted jobs for today"
          items={today || []}
          loading={today === null}
          empty="Nothing scheduled for today."
          to="/service-provider/bookings"
          cta="Open bookings"
        />
        <AgendaCard
          title="Needs your response"
          subtitle="New requests waiting for you"
          items={pendingReqs || []}
          loading={pendingReqs === null}
          empty="You are all caught up. No pending requests."
          to="/service-provider/bookings"
          cta="Review"
          showDate
        />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Charts">
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-h3 font-semibold text-ink">Bookings</h2>
              <p className="text-sm text-ink-3">Requests received vs completed</p>
            </div>
            <Select aria-label="Time range" value={timeRange} onChange={(e) => setTimeRange(e.target.value)} wrapperClassName="w-40" className="h-9! text-sm">
              <option value="week">Last 7 days</option>
              <option value="month">Last 4 weeks</option>
              <option value="quarter">Last 3 months</option>
            </Select>
          </div>
          {chartsLoading ? <ChartSkeleton /> : hasPerfData ? (
            <Suspense fallback={<ChartSkeleton />}><PerformanceChart data={performance} /></Suspense>
          ) : <p className="grid h-[280px] place-items-center text-sm text-ink-3">Bookings will appear here once you receive them.</p>}
        </Card>
        <Card>
          <div className="mb-4">
            <h2 className="text-h3 font-semibold text-ink">Revenue</h2>
            <p className="text-sm text-ink-3">Net earnings from paid invoices, last 6 months</p>
          </div>
          {revSeries === null ? <ChartSkeleton /> : hasRevenueData ? (
            <Suspense fallback={<ChartSkeleton />}><RevenueChart data={revenue} /></Suspense>
          ) : <p className="grid h-[280px] place-items-center text-sm text-ink-3">Revenue will appear here after your first completed job.</p>}
        </Card>
      </section>

      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <h2 className="text-h3 font-semibold text-ink">Recent bookings</h2>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input
                type="search"
                aria-label="Search recent bookings"
                placeholder="Search customer or service"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-9 w-full rounded-control border border-line-strong bg-surface pl-9 pr-3 text-sm text-ink hover:border-ink-3 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20 sm:w-60"
              />
            </div>
            <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} wrapperClassName="sm:w-40" className="h-9! text-sm">
              <option value="all">All statuses</option>
              {Object.entries(BOOKING_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col gap-3 p-5 pt-0" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-4 pt-0 sm:p-5 sm:pt-0">
            <EmptyState
              icon={Inbox}
              title={recent.length ? 'No matching bookings' : 'No bookings yet'}
              description={recent.length ? 'Try a different search or status.' : 'New booking requests will show up here.'}
              action={recent.length ? <Button variant="secondary" onClick={() => { setSearchInput(''); setStatusFilter('all'); }}>Clear filters</Button> : undefined}
            />
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2 text-xs font-semibold text-ink-3">
                  <tr>
                    <th scope="col" className="py-2.5 pl-5 pr-3">Customer</th>
                    <th scope="col" className="px-3 py-2.5">Service</th>
                    <th scope="col" className="px-3 py-2.5">When</th>
                    <th scope="col" className="px-3 py-2.5">Status</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Amount</th>
                    <th scope="col" className="py-2.5 pl-1 pr-4"><span className="sr-only">Open</span></th>
                  </tr>
                </thead>
                <tbody>{filtered.map((s) => <RecentRow key={s.id} s={s} onOpen={goBookings} />)}</tbody>
              </table>
            </div>
            <ul className="md:hidden">{filtered.map((s) => <RecentCard key={s.id} s={s} onOpen={goBookings} />)}</ul>
            <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm sm:px-5">
              <span className="tnum text-ink-3">Showing {filtered.length} of {recent.length}</span>
              <Link to="/service-provider/bookings" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                All bookings <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </>
        )}
      </Card>

      <section aria-label="Shortcuts" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {ACTIONS.map(({ icon, label, to }) => {
          const Icon = icon;
          return (
          <Card key={to} as={Link} to={to} padding="sm" interactive className="flex items-center gap-3 font-medium text-ink">
            <span className="grid size-9 place-items-center rounded-control bg-brand-soft text-brand"><Icon size={18} aria-hidden="true" /></span>
            {label}
          </Card>
          );
        })}
      </section>

      <NeedSupportModal
        isOpen={showSupport}
        onClose={() => setShowSupport(false)}
        onSuccess={() => toast.success('Thank you! We will review your request soon.')}
      />
    </div>
  );
};

export default ProviderDashboard;
