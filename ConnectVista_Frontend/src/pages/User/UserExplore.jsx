import SEO from "../../components/SEO";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { AlertCircle, GitCompareArrows, List, Map as MapIcon, RotateCcw, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import toast from "react-hot-toast";
import { serviceAPI } from "../../services/serviceAPI";
import { Badge, Button, EmptyState, Input, Modal, PageHeader, Select, Skeleton, cx } from "../../components/ui";
import { useDebouncedValue, useFavorites, useUserLocation } from "../../components/User/hooks";
import { addRecentlyViewed } from "../../components/User/recentlyViewed";
import { ACTIVE_STATUSES, formatDistance, inr } from "../../components/User/bookingStatus";
import { iconForCategory } from "../../components/User/categoryIcon";
import ProviderCard from "../../components/User/ProviderCard";
import ProviderProfileModal from "../../components/User/ProviderProfileModal";
import BookingModal from "./UserBookingModel";

const ProviderMap = lazy(() => import("../../components/User/ProviderMap"));

const SORTS = [
  { value: "distance", label: "Nearest first" },
  { value: "rating", label: "Highest rated" },
  { value: "popular", label: "Most popular" },
  { value: "experience", label: "Most experienced" },
  { value: "price-low", label: "Price: low to high" },
  { value: "price-high", label: "Price: high to low" },
];
const RADII = [5, 10, 15, 25, 50];
const VIEWS = [{ id: "list", label: "List", Icon: List }, { id: "map", label: "Map", Icon: MapIcon }];
const MAX_COMPARE = 3;
const PAGE_SIZE = 20;
const priceOf = (p) => p.serviceDetails?.minPrice ?? p.startingPrice ?? null;

function CompareModal({ providers, onClose, onRemove, onView }) {
  const rows = [
    ["Rating", (p) => `${(p.rating?.average || 0).toFixed(1)} (${p.rating?.count || 0})`],
    ["Starting price", (p) => (priceOf(p) != null ? inr(priceOf(p)) : "On request")],
    ["Distance", (p) => (p.distance != null ? formatDistance(p.distance) : "-")],
    ["Experience", (p) => `${p.experienceYears ?? 0} yr`],
    ["Jobs completed", (p) => p.totalJobsCompleted ?? 0],
    ["Verified", (p) => (p.isVerified ? "Yes" : "No")],
    ["Availability", (p) => (p.isAvailable !== false ? "Available" : "Busy")],
  ];
  return (
    <Modal open onClose={onClose} size="lg" title="Compare providers" description="Side by side, so the choice is easy.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <thead>
            <tr>
              <th className="w-32 py-2 text-left font-medium text-ink-3"><span className="sr-only">Attribute</span></th>
              {providers.map((p) => (
                <th key={p._id} scope="col" className="px-3 py-2 text-left align-top">
                  <span className="block font-display text-base font-semibold text-ink">{p.businessName || p.name}</span>
                  <button type="button" onClick={() => onRemove(p)} className="text-xs font-normal text-ink-3 hover:text-danger hover:underline cursor-pointer">Remove</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(([label, fn]) => (
              <tr key={label}>
                <th scope="row" className="py-2.5 pr-3 text-left font-medium text-ink-3">{label}</th>
                {providers.map((p) => <td key={p._id} className="tnum px-3 py-2.5 text-ink">{fn(p)}</td>)}
              </tr>
            ))}
            <tr>
              <th scope="row" className="py-3" />
              {providers.map((p) => (
                <td key={p._id} className="px-3 py-3"><Button size="sm" variant="secondary" onClick={() => onView(p)}>View profile</Button></td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

const UserExplore = () => {
  const [params, setParams] = useSearchParams();
  const categoryId = params.get("categoryId") || params.get("serviceId");
  const serviceName = params.get("serviceName") || "";

  const { location, error: locationError } = useUserLocation();
  const { favorites, toggleFavorite } = useFavorites();

  const [categories, setCategories] = useState({ status: "loading", items: [] });
  const [providers, setProviders] = useState({ status: "idle", items: [], pagination: null, loadingMore: false });
  const reqId = useRef(0);
  const [userBookings, setUserBookings] = useState([]);

  const [view, setView] = useState("list");
  const [sortBy, setSortBy] = useState("distance");
  const [radius, setRadius] = useState(15);
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search, 250).trim().toLowerCase();
  const [minRating, setMinRating] = useState(0);
  const [maxPrice, setMaxPrice] = useState("");
  const maxPriceQ = useDebouncedValue(maxPrice, 450);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const [selected, setSelected] = useState(null);
  const [mapPick, setMapPick] = useState(null);
  const [bookingFor, setBookingFor] = useState(null);
  const [compare, setCompare] = useState([]);
  const [showCompare, setShowCompare] = useState(false);

  // Category list (also used to resolve a free-text search from Home).
  const loadCategories = useCallback(async () => {
    setCategories((c) => ({ ...c, status: "loading" }));
    try {
      const res = await serviceAPI.getSeekerServices({});
      setCategories({ status: res.success ? "ready" : "error", items: res.data || [] });
    } catch {
      setCategories({ status: "error", items: [] });
    }
  }, []);
  useEffect(() => { loadCategories(); }, [loadCategories]);

  useEffect(() => {
    serviceAPI.getSeekerBookings().then((r) => r.success && setUserBookings(r.data.bookings || [])).catch(() => {});
  }, []);

  // Home passes ?serviceName= only; map it to a category when we can.
  const resolved = useMemo(() => {
    if (categoryId || !serviceName || categories.status !== "ready") return null;
    const term = serviceName.toLowerCase();
    return categories.items.find((c) => c.name.toLowerCase().includes(term) || term.includes(c.name.toLowerCase().split(/[ &,]/)[0])) || null;
  }, [categoryId, serviceName, categories]);

  useEffect(() => {
    if (resolved) setParams({ categoryId: resolved.id, serviceName: resolved.name }, { replace: true });
  }, [resolved, setParams]);

  // Rating, price, verified and availability are filtered by the server (debounced price input).
  const loadProviders = useCallback(async (pageNum = 1) => {
    if (!categoryId || !location) return;
    const id = ++reqId.current;
    const more = pageNum > 1;
    setProviders((p) => (more ? { ...p, loadingMore: true } : { status: "loading", items: [], pagination: null, loadingMore: false }));
    try {
      const res = await serviceAPI.getNearbyProviders(categoryId, {
        lat: location.lat, lng: location.lng, radius, sortBy, page: pageNum, limit: PAGE_SIZE,
        minRating: minRating || undefined, maxPrice: parseFloat(maxPriceQ) > 0 ? maxPriceQ : undefined,
        verified: verifiedOnly, available: availableOnly,
      });
      if (id !== reqId.current) return;
      if (!res.success) throw new Error(res.message);
      const list = res.data?.providers || [];
      setProviders((p) => ({ status: "ready", items: more ? [...p.items, ...list.filter((n) => !p.items.some((o) => o._id === n._id))] : list, pagination: res.data?.pagination || null, loadingMore: false }));
    } catch (e) {
      if (id !== reqId.current) return;
      console.error("Error fetching nearby providers:", e);
      if (more) {
        toast.error("Could not load more providers");
        setProviders((p) => ({ ...p, loadingMore: false }));
      } else setProviders({ status: "error", items: [], pagination: null, loadingMore: false });
    }
  }, [categoryId, location, radius, sortBy, minRating, maxPriceQ, verifiedOnly, availableOnly]);
  useEffect(() => { loadProviders(1); }, [loadProviders]);

  const activeBookingInCategory = useMemo(() => {
    if (!categoryId) return false;
    return userBookings.some((b) => {
      const id = b.serviceId?._id || b.serviceId?.id || b.serviceId;
      return id === categoryId && ACTIVE_STATUSES.includes(b.status);
    });
  }, [userBookings, categoryId]);

  const filtered = useMemo(
    () => (q ? providers.items.filter((p) => `${p.name || ""} ${p.businessName || ""} ${p.description || ""}`.toLowerCase().includes(q)) : providers.items),
    [providers.items, q]
  );
  const total = providers.pagination?.total ?? providers.items.length;
  const hasMore = !!providers.pagination && providers.pagination.page < (providers.pagination.pages || providers.pagination.totalPages || 1);
  const filtersActive = !!(minRating || maxPriceQ || verifiedOnly || availableOnly);

  const activeFilterCount = [minRating, maxPrice, verifiedOnly, availableOnly].filter(Boolean).length;
  const resetFilters = () => { setSearch(""); setMinRating(0); setMaxPrice(""); setVerifiedOnly(false); setAvailableOnly(false); };

  const openProfile = useCallback((p) => {
    setSelected(p);
    addRecentlyViewed(p, { categoryId, serviceName });
  }, [categoryId, serviceName]);

  const startBooking = useCallback((p) => { setSelected(null); setShowCompare(false); setBookingFor(p); }, []);

  const toggleCompare = useCallback((p) => {
    setCompare((prev) => (prev.some((x) => x._id === p._id) ? prev.filter((x) => x._id !== p._id) : prev.length >= MAX_COMPARE ? prev : [...prev, p]));
  }, []);

  const pickCategory = (c) => setParams({ categoryId: c.id, serviceName: c.name });
  const resolving = !categoryId && !!serviceName && categories.status === "loading";

  /* ---------- No category chosen yet ---------- */
  if (!categoryId) {
    return (
      <div className="container-page py-6 sm:py-10">
        <SEO title="Providers" noindex />
        <PageHeader
          title={serviceName ? `Results for "${serviceName}"` : "Explore providers"}
          description="Choose a service to see verified providers near you."
        />
        {(resolving || categories.status === "loading") && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
            {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-20 w-full !rounded-card" />)}
          </div>
        )}
        {categories.status === "error" && (
          <EmptyState icon={AlertCircle} title="Could not load services" description="Check your connection and try again." action={<Button onClick={loadCategories}>Retry</Button>} />
        )}
        {categories.status === "ready" && !resolved && (
          <>
            {serviceName && <p className="mb-4 text-ink-2">We could not match that search to a service. Pick one below.</p>}
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {categories.items.map((c) => {
                const Icon = iconForCategory(`${c.id} ${c.name}`);
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => pickCategory(c)} className="flex w-full items-center gap-3 rounded-card border border-line bg-surface p-4 text-left transition-colors hover:border-brand cursor-pointer">
                      <span className="grid size-10 place-items-center rounded-control bg-brand-soft text-brand"><Icon size={20} aria-hidden="true" /></span>
                      <span className="font-medium text-ink">{c.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    );
  }

  /* ---------- Provider results ---------- */
  const loading = providers.status === "loading" || providers.status === "idle";
  const filtersPanel = (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Select label="Distance" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
        {RADII.map((r) => <option key={r} value={r}>Within {r} km</option>)}
      </Select>
      <Select label="Minimum rating" value={minRating} onChange={(e) => setMinRating(Number(e.target.value))}>
        <option value={0}>Any rating</option>
        <option value={3}>3.0 and up</option>
        <option value={4}>4.0 and up</option>
        <option value={4.5}>4.5 and up</option>
      </Select>
      <Input label="Max starting price" type="number" inputMode="numeric" min="0" step="100" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Any" />
      <fieldset className="flex flex-col justify-end gap-2 pb-1.5 text-sm text-ink-2">
        <legend className="sr-only">Provider status</legend>
        <label className="inline-flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />Verified only</label>
        <label className="inline-flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} />Available today</label>
      </fieldset>
    </div>
  );

  return (
    <div className="container-page py-6 pb-28 sm:py-10 sm:pb-28">
        <SEO title="Providers" noindex />
      <PageHeader
        breadcrumb={<Link to="/user/services" className="hover:text-brand hover:underline">All services</Link>}
        title={serviceName || "Service providers"}
        description={
          loading ? "Searching nearby providers..." : (
            <><span className="tnum font-semibold text-ink">{q ? filtered.length : total}</span> provider{(q ? filtered.length : total) === 1 ? "" : "s"} within {radius} km{q && hasMore ? " (loaded so far)" : ""}</>
          )
        }
        actions={
          <div role="group" aria-label="Layout" className="flex rounded-control bg-surface-2 p-1">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" onClick={() => setView(v.id)} aria-pressed={view === v.id}
                className={cx("inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors cursor-pointer", view === v.id ? "bg-surface text-brand shadow-xs" : "text-ink-3 hover:text-ink")}>
                <v.Icon size={16} aria-hidden="true" />{v.label}
              </button>
            ))}
          </div>
        }
      />

      {locationError && (
        <p role="status" className="mb-5 flex items-start gap-2 rounded-control bg-warning-soft px-4 py-3 text-sm text-warning">
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{locationError}
        </p>
      )}

      <div className="mb-6 rounded-card border border-line bg-surface p-4 shadow-xs">
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr] lg:grid-cols-[2fr_1fr_1fr]">
          <Input label="Search providers" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or keyword" iconLeft={<Search size={17} aria-hidden="true" />} />
          <Select label="Sort by" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          <Select label="Service" wrapperClassName="sm:col-span-2 lg:col-span-1" value={categoryId} onChange={(e) => { const c = categories.items.find((x) => x.id === e.target.value); if (c) pickCategory(c); }}>
            {!categories.items.some((c) => c.id === categoryId) && <option value={categoryId}>{serviceName || "Current service"}</option>}
            {categories.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>

        <button type="button" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters} className="mt-3 inline-flex h-9 items-center gap-2 text-sm font-medium text-brand hover:underline lg:hidden cursor-pointer">
          <SlidersHorizontal size={16} aria-hidden="true" />Filters{activeFilterCount > 0 && <Badge tone="brand" className="tnum">{activeFilterCount}</Badge>}
        </button>
        <div className={cx("mt-3 border-t border-line pt-3", showFilters ? "block" : "hidden lg:block")}>
          {filtersPanel}
          {(activeFilterCount > 0 || search) && (
            <Button size="sm" variant="ghost" className="mt-2" onClick={resetFilters} iconLeft={<RotateCcw size={14} aria-hidden="true" />}>Reset filters</Button>
          )}
        </div>
      </div>

      {loading && (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-60 w-full !rounded-card" />)}
        </div>
      )}

      {providers.status === "error" && (
        <EmptyState icon={AlertCircle} title="We could not load providers" description="Something went wrong on our side or your connection dropped." action={<Button onClick={() => loadProviders(1)} iconLeft={<RotateCcw size={16} aria-hidden="true" />}>Retry</Button>} />
      )}

      {providers.status === "ready" && filtered.length === 0 && (
        <EmptyState
          icon={SearchX}
          title="No providers found"
          description={providers.items.length || filtersActive ? "Your filters hide every result. Loosen them to see more." : `Nobody is listed for this service within ${radius} km. Try a wider distance.`}
          action={providers.items.length || filtersActive || q ? <Button variant="secondary" onClick={resetFilters}>Clear filters</Button> : radius < 50 ? <Button variant="secondary" onClick={() => setRadius(50)}>Search within 50 km</Button> : undefined}
        />
      )}

      {providers.status === "ready" && filtered.length > 0 && view === "list" && (
        <ul className="grid gap-4 md:grid-cols-2">
          {filtered.map((p) => (
            <li key={p._id}>
              <ProviderCard
                provider={p}
                isFavorite={favorites.has(p._id)}
                onToggleFavorite={toggleFavorite}
                onView={openProfile}
                onBook={startBooking}
                bookDisabled={activeBookingInCategory}
                compared={compare.some((x) => x._id === p._id)}
                onToggleCompare={compare.length >= MAX_COMPARE && !compare.some((x) => x._id === p._id) ? undefined : toggleCompare}
              />
            </li>
          ))}
        </ul>
      )}

      {providers.status === "ready" && filtered.length > 0 && view === "map" && (
        <div className="relative">
          <Suspense fallback={<Skeleton className="h-[65vh] w-full !rounded-card" />}>
            <ProviderMap className="h-[65vh] min-h-[22rem]" providers={filtered} userLocation={location} selectedId={mapPick?._id} onSelect={setMapPick} />
          </Suspense>
          {mapPick && (
            <div className="absolute inset-x-3 bottom-3 z-[500] animate-pop">
              <div className="relative">
                <ProviderCard provider={mapPick} isFavorite={favorites.has(mapPick._id)} onToggleFavorite={toggleFavorite} onView={openProfile} onBook={startBooking} bookDisabled={activeBookingInCategory} />
                <button type="button" onClick={() => setMapPick(null)} aria-label="Close provider preview" className="absolute right-12 top-3.5 grid size-8 place-items-center rounded-full text-ink-3 hover:bg-surface-2 cursor-pointer"><X size={16} aria-hidden="true" /></button>
              </div>
            </div>
          )}
        </div>
      )}

      {providers.status === "ready" && hasMore && (
        <div className="mt-6 flex flex-col items-center gap-1">
          <Button variant="secondary" loading={providers.loadingMore} onClick={() => loadProviders(providers.pagination.page + 1)}>Load more</Button>
          <p className="tnum text-xs text-ink-3" aria-live="polite">Showing {providers.items.length} of {total}</p>
        </div>
      )}

      {compare.length > 0 && (
        <div className="fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-lg lg:bottom-5">
          <p className="min-w-0 truncate text-sm text-ink-2">
            <span className="tnum font-semibold text-ink">{compare.length}</span> of {MAX_COMPARE} selected
          </p>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="ghost" onClick={() => setCompare([])}>Clear</Button>
            <Button size="sm" disabled={compare.length < 2} onClick={() => setShowCompare(true)} iconLeft={<GitCompareArrows size={15} aria-hidden="true" />}>Compare</Button>
          </div>
        </div>
      )}

      {selected && (
        <ProviderProfileModal
          provider={selected}
          onClose={() => setSelected(null)}
          onBook={startBooking}
          isFavorite={favorites.has(selected._id)}
          onToggleFavorite={toggleFavorite}
          bookDisabled={activeBookingInCategory}
        />
      )}
      {showCompare && compare.length > 1 && (
        <CompareModal providers={compare} onClose={() => setShowCompare(false)} onRemove={toggleCompare} onView={(p) => { setShowCompare(false); openProfile(p); }} />
      )}
      {bookingFor && (
        <BookingModal
          provider={bookingFor}
          onClose={() => setBookingFor(null)}
          onSuccess={() => {
            setBookingFor(null);
            serviceAPI.getSeekerBookings().then((r) => r.success && setUserBookings(r.data.bookings || [])).catch(() => {});
          }}
        />
      )}
    </div>
  );
};

export default UserExplore;
