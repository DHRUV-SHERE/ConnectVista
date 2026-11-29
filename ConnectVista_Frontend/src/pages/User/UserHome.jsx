import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CalendarCheck, Clock, Heart, History, MapPin, Search, Star } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { serviceAPI } from "../../services/serviceAPI";
import { Badge, Button, Card, EmptyState, Input, Skeleton } from "../../components/ui";
import { iconForCategory } from "../../components/User/categoryIcon";
import { getRecentlyViewed, clearRecentlyViewed } from "../../components/User/recentlyViewed";
import { ACTIVE_STATUSES, formatDate, formatTime, inr, statusInfo } from "../../components/User/bookingStatus";

const QUICK = ["Plumbing", "Electrical", "Cleaning", "Painting", "Appliance repair"];

const Home = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [query, setQuery] = useState("");

  const [categories, setCategories] = useState({ status: "loading", items: [] });
  const [next, setNext] = useState({ status: "loading", booking: null });
  const [favorites, setFavorites] = useState([]);
  const [recent, setRecent] = useState(() => getRecentlyViewed());

  const loadCategories = useCallback(async () => {
    setCategories((c) => ({ ...c, status: "loading" }));
    try {
      const res = await serviceAPI.getSeekerServices({});
      setCategories({ status: res.success ? "ready" : "error", items: res.data || [] });
    } catch {
      setCategories({ status: "error", items: [] });
    }
  }, []);

  useEffect(() => {
    loadCategories();
    serviceAPI
      .getSeekerBookings({ limit: 10 })
      .then((res) => {
        const list = res.data?.bookings || [];
        const upcoming = list
          .filter((b) => ACTIVE_STATUSES.includes(b.status))
          .sort((a, b) => new Date(a.bookingDate) - new Date(b.bookingDate))[0];
        setNext({ status: "ready", booking: upcoming || null });
      })
      .catch(() => setNext({ status: "error", booking: null }));
    serviceAPI
      .getFavoriteProviders()
      .then((res) => res.success && setFavorites((res.data || []).slice(0, 4)))
      .catch(() => {});
  }, [loadCategories]);

  const goSearch = (term) => {
    const q = (term ?? query).trim();
    if (!q) {
      navigate("/user/services");
      return;
    }
    navigate(`/user/explore?serviceName=${encodeURIComponent(q)}`);
  };

  const firstName = useMemo(() => (user?.name || "").split(" ")[0], [user]);

  return (
    <div className="container-page space-y-10 py-6 sm:space-y-12 sm:py-10">
      {/* Search */}
      <section aria-labelledby="home-title" className="rise">
        <h1 id="home-title" className="text-h1 font-semibold text-ink">
          {firstName ? `What do you need done, ${firstName}?` : "What do you need done?"}
        </h1>
        <p className="mt-2 max-w-xl text-ink-2">Search a service, compare verified providers nearby and book a slot.</p>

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

        <div className="mt-4 flex flex-wrap gap-2" aria-label="Popular searches">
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

      {/* Next booking + recently viewed */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="next-title">
          <h2 id="next-title" className="mb-3 font-display text-h3 font-semibold text-ink">Your next booking</h2>
          {next.status === "loading" && <Skeleton className="h-36 w-full !rounded-card" />}
          {next.status === "error" && (
            <Card tone="muted" className="text-sm text-ink-2">Could not load your bookings. <Link to="/user/bookings" className="font-medium text-brand hover:underline">Open bookings</Link></Card>
          )}
          {next.status === "ready" && !next.booking && (
            <EmptyState
              icon={CalendarCheck}
              title="Nothing scheduled"
              description="Book a provider and your upcoming visit will show up here."
              action={<Button as={Link} to="/user/services" size="sm">Find a service</Button>}
              className="py-8"
            />
          )}
          {next.booking && (
            <Card as={Link} to="/user/bookings" interactive className="block">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-display text-lg font-semibold text-ink">
                    {next.booking.providerId?.businessName || next.booking.providerId?.name || "Service provider"}
                  </p>
                  <p className="mt-0.5 text-sm text-ink-2">{next.booking.serviceId?.name || "Service booking"}</p>
                </div>
                <Badge tone={statusInfo(next.booking.status).tone} dot>{statusInfo(next.booking.status).label}</Badge>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-2">
                <span className="inline-flex items-center gap-1.5"><CalendarCheck size={15} aria-hidden="true" />{formatDate(next.booking.bookingDate)}</span>
                <span className="inline-flex items-center gap-1.5"><Clock size={15} aria-hidden="true" />{formatTime(next.booking.bookingTime)}</span>
                <span className="tnum ml-auto font-semibold text-ink">{inr(next.booking.totalPrice)}</span>
              </div>
            </Card>
          )}
        </section>

        <section aria-labelledby="recent-title">
          <div className="mb-3 flex items-center justify-between">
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

      {/* Categories */}
      <section aria-labelledby="cat-title">
        <div className="mb-4 flex items-end justify-between gap-4">
          <h2 id="cat-title" className="font-display text-h2 font-semibold text-ink">Browse by service</h2>
          <Link to="/user/services" className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand hover:underline">
            All services <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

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

      {/* Favourites */}
      {favorites.length > 0 && (
        <section aria-labelledby="fav-title">
          <div className="mb-3 flex items-end justify-between gap-4">
            <h2 id="fav-title" className="font-display text-h3 font-semibold text-ink">Saved providers</h2>
            <Link to="/user/profile" className="text-sm font-medium text-brand hover:underline">Manage</Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {favorites.map((f) => (
              <li key={f.provider?.id} className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
                <Heart size={18} className="shrink-0 fill-danger text-danger" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{f.provider?.businessName || f.provider?.name}</span>
                  <span className="block truncate text-sm text-ink-3">{f.provider?.businessAddress?.city || "Service provider"}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default Home;
