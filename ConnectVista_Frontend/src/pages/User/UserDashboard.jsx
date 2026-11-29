import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowRight, Bell, CalendarCheck, CircleCheck, FileText, Search, Wallet } from "lucide-react";
import { serviceAPI } from "../../services/serviceAPI";
import { invoiceAPI } from "../../services/invoiceAPI";
import { useSocket } from "../../contexts/SocketContext";
import { Badge, Button, EmptyState, PageHeader, Skeleton, StatCard } from "../../components/ui";
import { ACTIVE_STATUSES, formatDate, inr, statusInfo } from "../../components/User/bookingStatus";

const UserDashboard = () => {
  const { unreadCount } = useSocket();
  const [state, setState] = useState({ status: "loading", bookings: [], invoices: [] });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading" }));
    try {
      const [b, i] = await Promise.all([serviceAPI.getSeekerBookings({ page: 1, limit: 10 }), invoiceAPI.getSeekerInvoices()]);
      setState({
        status: "ready",
        bookings: b.success ? b.data?.bookings || [] : [],
        invoices: i.success && Array.isArray(i.data) ? i.data : [],
      });
    } catch (e) {
      console.error("Dashboard load error:", e);
      setState({ status: "error", bookings: [], invoices: [] });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const stats = useMemo(
    () => ({
      active: state.bookings.filter((b) => ACTIVE_STATUSES.includes(b.status)).length,
      completed: state.bookings.filter((b) => b.status === "completed").length,
      spent: state.invoices.reduce((s, inv) => s + (inv.grandTotal || 0), 0),
    }),
    [state]
  );
  const loading = state.status === "loading";

  return (
    <div className="container-page py-6 sm:py-10">
      <PageHeader
        title="Dashboard"
        description="Your bookings and spending at a glance."
        actions={<Button as={Link} to="/user/services" iconLeft={<Search size={16} aria-hidden="true" />}>Find a service</Button>}
      />

      {state.status === "error" ? (
        <EmptyState icon={AlertCircle} title="Could not load your dashboard" description="Check your connection and try again." action={<Button onClick={load}>Retry</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Active bookings" value={stats.active} icon={CalendarCheck} loading={loading} />
            <StatCard label="Completed" value={stats.completed} icon={CircleCheck} loading={loading} />
            <StatCard label="Total spent" value={inr(stats.spent)} icon={Wallet} loading={loading} />
            <StatCard label="Unread alerts" value={unreadCount || 0} icon={Bell} loading={loading} />
          </div>

          <div className="mt-8 grid gap-8 lg:grid-cols-3">
            <section className="lg:col-span-2" aria-labelledby="rb">
              <div className="mb-3 flex items-center justify-between">
                <h2 id="rb" className="font-display text-h3 font-semibold text-ink">Recent bookings</h2>
                <Link to="/user/bookings" className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">View all <ArrowRight size={14} aria-hidden="true" /></Link>
              </div>
              {loading ? (
                <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full !rounded-card" />)}</div>
              ) : state.bookings.length === 0 ? (
                <EmptyState icon={CalendarCheck} title="No bookings yet" description="Book a provider to see it here." action={<Button as={Link} to="/user/services" size="sm">Browse services</Button>} className="py-10" />
              ) : (
                <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                  {state.bookings.slice(0, 4).map((b) => (
                    <li key={b._id}>
                      <Link to="/user/bookings" className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2">
                        <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-control bg-brand-soft font-display font-semibold text-brand-ink">
                          {b.providerId?.businessImages?.[0]?.url
                            ? <img src={b.providerId.businessImages[0].url} alt="" width="44" height="44" loading="lazy" decoding="async" className="size-full object-cover" />
                            : (b.providerId?.businessName || "P").charAt(0).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-ink">{b.providerId?.businessName || "Service provider"}</span>
                          <span className="block text-sm text-ink-3">{formatDate(b.bookingDate)}</span>
                        </span>
                        <span className="flex flex-col items-end gap-1">
                          <span className="tnum text-sm font-semibold text-ink">{inr(b.totalPrice)}</span>
                          <Badge tone={statusInfo(b.status).tone}>{statusInfo(b.status).label}</Badge>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="ri">
              <div className="mb-3 flex items-center justify-between">
                <h2 id="ri" className="font-display text-h3 font-semibold text-ink">Recent invoices</h2>
                <Link to="/user/invoices" className="text-sm font-medium text-brand hover:underline">View all</Link>
              </div>
              {loading ? (
                <Skeleton className="h-40 w-full !rounded-card" />
              ) : state.invoices.length === 0 ? (
                <EmptyState icon={FileText} title="No invoices yet" description="They appear after a service is completed." className="py-10" />
              ) : (
                <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
                  {state.invoices.slice(0, 4).map((inv) => (
                    <li key={inv._id}>
                      <Link to="/user/invoices" className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-ink">{inv.providerId?.businessName || inv.providerId?.name}</span>
                          <span className="tnum block text-xs text-ink-3">{new Date(inv.createdAt).toLocaleDateString("en-IN")}</span>
                        </span>
                        <span className="tnum font-semibold text-ink">{inr(inv.grandTotal)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};

export default UserDashboard;
