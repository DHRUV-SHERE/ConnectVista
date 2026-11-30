import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Bell, CalendarCheck, Clock, FileText, Heart, History, MapPin, Search, Star, Wallet } from "lucide-react";
import SEO from "../../components/SEO";
import { useAuth } from "../../contexts/AuthContext";
import { useSocket } from "../../contexts/SocketContext";
import { serviceAPI } from "../../services/serviceAPI";
import { invoiceAPI } from "../../services/invoiceAPI";
import { Badge, Button, Card, EmptyState, Input, Skeleton, StatCard } from "../../components/ui";
import { useUserLocation } from "../../components/User/hooks";
import { iconForCategory } from "../../components/User/categoryIcon";
import { getRecentlyViewed, clearRecentlyViewed } from "../../components/User/recentlyViewed";
import { ACTIVE_STATUSES, formatDate, formatTime, inr, statusInfo } from "../../components/User/bookingStatus";

const QUICK = ["Plumbing", "Electrical", "Cleaning", "Painting", "Appliance repair"];
const shortDate = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

const SectionHead = ({ id, title, to, linkLabel = "View all" }) => (
  <div className="mb-3 flex items-center justify-between gap-4">
    <h2 id={id} className="font-display text-h3 font-semibold text-ink">{title}</h2>
    {to && (
      <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand hover:underline">
        {linkLabel} <ArrowRight size={14} aria-hidden="true" />
      </Link>
    )}
  </div>
);

const Home = () => {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { unreadCount, subscribe } = useSocket();
  const { location } = useUserLocation();
  const [query, setQuery] = useState("");

  const [categories, setCategories] = useState({ status: "loading", items: [] });
  const [bookings, setBookings] = useState({ status: "loading", upcoming: [] });
  const [invoices, setInvoices] = useState({ status: "loading", items: [] });
  const [activity, setActivity] = useState({ status: "loading", items: [] });
  const [favorites, setFavorites] = useState([]);
  const [recent, setRecent] = useState(() => getRecentlyViewed());

  const loadCategories = useCallback(async () => {
    if (!location) return; // nearby counts need the user's position (a default area is used when permission is denied)
    setCategories((c) => ({ ...c, status: "loading" }));
    try {
      const res = await serviceAPI.getSeekerServices({ lat: location.lat, lng: location.lng });
      setCategories({ status: res.success ? "ready" : "error", items: res.data || [] });
    } catch {
      setCategories({ status: "error", items: [] });
    }
  }, [location]);

  const loadBookings = useCallback(() => {
    serviceAPI
      .getSeekerBookings({ limit: 20 })
      .then((res) => {
        const upcoming = (res.data?.bookings || [])
          .filter((b) => ACTIVE_STATUSES.includes(b.status))
          .sort((a, b) => new Date(a.bookingDate) - new Date(b.bookingDate));
        setBookings({ status: "ready", upcoming });
      })
      .catch(() => setBookings({ status: "error", upcoming: [] }));
  }, []);

  const loadActivity = useCallback(() => {
    serviceAPI
      .getNotifications({ limit: 5 })
      .then((res) => setActivity({ status: "ready", items: res.data?.notifications || [] }))
      .catch(() => setActivity({ status: "error", items: [] }));
  }, []);

  const loadInvoices = useCallback(() => {
    invoiceAPI
      .getSeekerInvoices()
      .then((res) => setInvoices({ status: "ready", items: res.success && Array.isArray(res.data) ? res.data : [] }))
      .catch(() => setInvoices({ status: "error", items: [] }));
  }, []);

  useEffect(() => {
    loadCategories();
    loadBookings();
    loadActivity();
    loadInvoices();
    serviceAPI
      .getFavoriteProviders()
      .then((res) => res.success && setFavorites((res.data || []).slice(0, 4)))
      .catch(() => {});
  }, [loadCategories, loadBookings, loadActivity, loadInvoices]);

  // keep the dashboard live when the server pushes booking or notification events
  useEffect(() => {
    const refresh = () => { loadBookings(); loadActivity(); loadInvoices(); };
    const offs = ["all", "socket:reconnected"].map((ev) => subscribe(ev, refresh));
    return () => offs.forEach((off) => off());
  }, [subscribe, loadBookings, loadActivity, loadInvoices]);

  const due = useMemo(() => invoices.items.filter((i) => i.paymentMethod === "online" && i.paymentStatus === "pending"), [invoices.items]);
  const dueAmount = due.reduce((sum, i) => sum + (i.amountDue ?? i.grandTotal ?? 0), 0);
  const spent = useMemo(() => invoices.items.filter((i) => i.paymentStatus === "paid").reduce((sum, i) => sum + (i.grandTotal || 0), 0), [invoices.items]);
  const statsLoading = bookings.status === "loading" || invoices.status === "loading";
  const invoiceRows = useMemo(() => [...due, ...invoices.items.filter((i) => !due.includes(i))].slice(0, 4), [due, invoices.items]);

  const goSearch = (term) => {
    const q = (term ?? query).trim();
    if (!q) {
      navigate("/user/services");
      return;
    }
    navigate(`/user/explore?serviceName=${encodeURIComponent(q)}`);
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = useMemo(() => (user?.name || profile?.name || "").split(" ")[0], [user, profile]);

  return (
    <div className="container-page space-y-10 py-6 sm:space-y-12 sm:py-10">
      <SEO title="Dashboard" noindex />

      {/* Welcome + search */}
      <section aria-labelledby="home-title" className="rise">
        <p className="text-sm font-medium text-ink-3">{greeting}</p>
        <h1 id="home-title" className="mt-1 text-h1 font-semibold text-ink">
          {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        </h1>
        <p className="mt-2 max-w-xl text-ink-2">What do you need done today? Search a service, compare verified providers nearby and book a slot.</p>

        <form
          role="search"
          onSubmit={(e) => { e.preventDefault(); goSearch(); }}
          className="mt-6 flex max-w-2xl flex-col gap-3 sm:flex-row"
        >
          <Input
            wrapperClassName="flex-1"
            aria-label="Service to search for"
            type="search"
            enterKeyHint="search"
            placeholder="Try plumber, AC repair, painting"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            iconLeft={<Search size={18} aria-hidden="true" />}
            className="!h-12"
          />
          <Button type="submit" size="lg" iconLeft={<Search size={18} aria-hidden="true" />}>Search</Button>
        </form>

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Popular searches">
          {QUICK.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => goSearch(t)}
              className="h-9 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink-2 transition-colors hover:border-brand hover:text-brand cursor-pointer"
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      {/* At a glance */}
      <section aria-label="Summary">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Upcoming bookings" value={bookings.status === "error" ? "-" : bookings.upcoming.length} icon={CalendarCheck} loading={statsLoading} />
          <StatCard label={due.length ? `To pay (${due.length} invoice${due.length === 1 ? "" : "s"})` : "To pay"} value={invoices.status === "error" ? "-" : inr(dueAmount)} icon={FileText} loading={statsLoading} />
          <StatCard label="Total spent" value={invoices.status === "error" ? "-" : inr(spent)} icon={Wallet} loading={statsLoading} />
          <StatCard label="Unread alerts" value={unreadCount || 0} icon={Bell} loading={statsLoading} />
        </div>
      </section>

      {/* Bookings + invoices */}
      <div className="grid gap-8 lg:grid-cols-3">
        <section aria-labelledby="next-title" className="min-w-0 lg:col-span-2">
          <SectionHead id="next-title" title="Upcoming bookings" to="/user/bookings" linkLabel="All bookings" />
          {bookings.status === "loading" && <div className="space-y-3" aria-busy="true">{[0, 1].map((i) => <Skeleton key={i} className="h-28 w-full !rounded-card" />)}</div>}
          {bookings.status === "error" && (
            <Card tone="muted" className="text-sm text-ink-2">Could not load your bookings. <button type="button" onClick={loadBookings} className="font-medium text-brand hover:underline cursor-pointer">Try again</button></Card>
          )}
          {bookings.status === "ready" && bookings.upcoming.length === 0 && (
            <EmptyState
              icon={CalendarCheck}
              title="Nothing scheduled"
              description="Book a provider and your upcoming visits will show up here."
              action={<Button as={Link} to="/user/services" size="sm">Find a service</Button>}
              className="py-8"
            />
          )}
          {bookings.upcoming.length > 0 && (
            <ul className="space-y-3">
              {bookings.upcoming.slice(0, 3).map((b) => (
                <li key={b._id}>
                  <Card as={Link} to="/user/bookings" interactive className="block">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-display text-lg font-semibold text-ink">{b.providerId?.businessName || b.providerId?.name || "Service provider"}</p>
                        <p className="mt-0.5 truncate text-sm text-ink-2">{b.serviceId?.name || "Service booking"}</p>
                      </div>
                      <Badge tone={statusInfo(b.status).tone} dot>{statusInfo(b.status).label}</Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-2">
                      <span className="inline-flex items-center gap-1.5"><CalendarCheck size={15} aria-hidden="true" />{formatDate(b.bookingDate)}</span>
                      <span className="inline-flex items-center gap-1.5"><Clock size={15} aria-hidden="true" />{formatTime(b.bookingTime)}</span>
                      <span className="tnum ml-auto font-semibold text-ink">{inr(b.totalPrice)}</span>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="inv-title" className="min-w-0">
          <SectionHead id="inv-title" title="Invoices" to="/user/invoices" />
          {invoices.status === "loading" && <Skeleton className="h-32 w-full !rounded-card" />}
          {invoices.status === "error" && (
            <Card tone="muted" className="text-sm text-ink-2">Could not load invoices. <button type="button" onClick={loadInvoices} className="font-medium text-brand hover:underline cursor-pointer">Try again</button></Card>
          )}
          {invoices.status === "ready" && invoiceRows.length === 0 && (
            <EmptyState icon={FileText} title="No invoices yet" description="They appear after a service is completed." className="py-8" />
          )}
          {invoiceRows.length > 0 && (
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
              {invoiceRows.map((inv) => {
                const isDue = due.includes(inv);
                return (
                  <li key={inv._id}>
                    <Link to="/user/invoices" className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{inv.providerId?.businessName || inv.providerId?.name || "Service provider"}</span>
                        <span className="tnum block text-xs text-ink-3">{shortDate(inv.createdAt)}</span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span className="tnum text-sm font-semibold text-ink">{inr(inv.grandTotal)}</span>
                        <Badge tone={isDue ? "warning" : inv.paymentStatus === "paid" ? "success" : "neutral"}>{isDue ? "Payment due" : inv.paymentStatus === "paid" ? "Paid" : "Unpaid"}</Badge>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Activity + recently viewed */}
      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="activity-title" className="min-w-0">
          <SectionHead id="activity-title" title="Recent activity" to="/user/notifications" />
          {activity.status === "loading" && <Skeleton className="h-32 w-full !rounded-card" />}
          {activity.status === "error" && (
            <Card tone="muted" className="text-sm text-ink-2">Could not load activity. <button type="button" onClick={loadActivity} className="font-medium text-brand hover:underline cursor-pointer">Try again</button></Card>
          )}
          {activity.status === "ready" && activity.items.length === 0 && (
            <EmptyState icon={Bell} title="No activity yet" description="Booking updates and payment receipts will appear here." className="py-8" />
          )}
          {activity.items.length > 0 && (
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
              {activity.items.map((n) => (
                <li key={n._id}>
                  <Link to={n.actionUrl?.startsWith("/user") ? n.actionUrl : "/user/notifications"} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
                    <span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${n.isRead ? "bg-line-strong" : "bg-brand-solid"}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm text-ink ${n.isRead ? "" : "font-semibold"}`}>{n.title}</span>
                      <span className="block truncate text-sm text-ink-3">{n.message}</span>
                    </span>
                    <time className="shrink-0 text-xs text-ink-3" dateTime={n.createdAt}>{shortDate(n.createdAt)}</time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="recent-title" className="min-w-0">
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 id="recent-title" className="font-display text-h3 font-semibold text-ink">Recently viewed</h2>
            {recent.length > 0 && (
              <button type="button" onClick={() => { clearRecentlyViewed(); setRecent([]); }} className="text-sm text-ink-3 hover:text-ink hover:underline cursor-pointer">Clear</button>
            )}
          </div>
          {recent.length === 0 ? (
            <EmptyState icon={History} title="No providers viewed yet" description="Providers you open will appear here so you can get back to them quickly." className="py-8" />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
              {recent.slice(0, 4).map((p) => (
                <li key={p.id}>
                  <Link
                    to={p.categoryId ? `/user/explore?categoryId=${p.categoryId}&serviceName=${encodeURIComponent(p.serviceName || "")}` : "/user/services"}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-control bg-brand-soft font-display font-semibold text-brand-ink">{p.name.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{p.name}</span>
                      <span className="flex items-center gap-2 text-sm text-ink-3">
                        {p.city && <span className="inline-flex items-center gap-1"><MapPin size={12} aria-hidden="true" />{p.city}</span>}
                        {p.rating > 0 && <span className="inline-flex items-center gap-1"><Star size={12} className="fill-sun text-sun" aria-hidden="true" /><span className="tnum">{p.rating.toFixed(1)}</span></span>}
                      </span>
                    </span>
                    {p.price != null && <span className="tnum text-sm font-semibold text-ink">from {inr(p.price)}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Saved providers */}
      {favorites.length > 0 && (
        <section aria-labelledby="fav-title">
          <SectionHead id="fav-title" title="Saved providers" to="/user/profile" linkLabel="Manage" />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {favorites.map((f) => (
              <li key={f.favoriteId || f.provider?.id}>
                <Link to="/user/profile" className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 transition-colors hover:border-line-strong hover:bg-surface-2">
                  <Heart size={18} className="shrink-0 fill-danger text-danger" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{f.provider?.businessName || f.provider?.name}</span>
                    <span className="block truncate text-sm text-ink-3">{f.provider?.businessAddress?.city || "Service provider"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Categories */}
      <section aria-labelledby="cat-title">
        <SectionHead id="cat-title" title="Browse by service" to="/user/services" linkLabel="All services" />

        {categories.status === "loading" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-busy="true">
            {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24 w-full !rounded-card" />)}
          </div>
        )}
        {categories.status === "error" && (
          <EmptyState title="Could not load services" description="Check your connection and try again." action={<Button variant="secondary" onClick={loadCategories}>Retry</Button>} />
        )}
        {categories.status === "ready" && categories.items.length === 0 && (
          <EmptyState title="No services listed yet" description="Providers are still joining in your area. Check back soon." />
        )}
        {categories.status === "ready" && categories.items.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {categories.items.slice(0, 8).map((c) => {
              const Icon = iconForCategory(`${c.id} ${c.name}`);
              return (
                <li key={c.id}>
                  <Link
                    to={`/user/explore?categoryId=${c.id}&serviceName=${encodeURIComponent(c.name)}`}
                    className="flex h-full flex-col gap-3 rounded-card border border-line bg-surface p-4 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md"
                  >
                    <span className="grid size-10 place-items-center rounded-control bg-brand-soft text-brand"><Icon size={20} aria-hidden="true" /></span>
                    <span>
                      <span className="block font-medium leading-snug text-ink">{c.name}</span>
                      <span className="tnum text-sm text-ink-3">{c.providerCount || 0} provider{c.providerCount === 1 ? "" : "s"} nearby</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};

export default Home;
