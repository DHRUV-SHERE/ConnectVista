import SEO from "../../components/SEO";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, LayoutGrid, List, Map as MapIcon, MapPin, RotateCcw, Search, SearchX } from "lucide-react";
import { serviceAPI } from "../../services/serviceAPI";
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, Skeleton, cx } from "../../components/ui";
import { useDebouncedValue, useUserLocation } from "../../components/User/hooks";
import { iconForCategory } from "../../components/User/categoryIcon";

const ProviderMap = lazy(() => import("../../components/User/ProviderMap"));

const SORTS = [
  { value: "popular", label: "Most providers" },
  { value: "price-low", label: "Price: low to high" },
  { value: "price-high", label: "Price: high to low" },
  { value: "name", label: "Name (A-Z)" },
];
const RADII = [5, 10, 15, 25, 50];
const VIEWS = [
  { id: "grid", label: "Grid view", icon: LayoutGrid },
  { id: "list", label: "List view", icon: List },
  { id: "map", label: "Map view", icon: MapIcon },
];

const toService = (s) => ({
  id: s.id,
  name: s.name,
  description: s.description,
  minPrice: s.priceRange?.min || 0,
  maxPrice: s.priceRange?.max || 0,
  priceFormatted: s.priceRange?.formatted || "Prices vary",
  providerCount: s.providerCount || 0,
  subServicesCount: s.subServicesCount || 0,
});

function ServiceTile({ service, layout, onOpen }) {
  const Icon = iconForCategory(`${service.id} ${service.name}`);
  return (
    <Card
      as="button"
      type="button"
      interactive
      onClick={() => onOpen(service)}
      className={cx("w-full text-left cursor-pointer", layout === "list" ? "flex items-center gap-4" : "flex h-full flex-col gap-4")}
      aria-label={`${service.name}, ${service.providerCount} providers nearby`}
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-card bg-brand-soft text-brand"><Icon size={24} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-semibold leading-snug text-ink">{service.name}</span>
        {service.description && <span className="mt-1 line-clamp-2 block text-sm text-ink-2">{service.description}</span>}
        <span className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="tnum font-semibold text-ink">{service.priceFormatted}</span>
          <span className="inline-flex items-center gap-1 text-ink-3"><MapPin size={13} aria-hidden="true" /><span className="tnum">{service.providerCount}</span> nearby</span>
          {service.subServicesCount > 0 && <span className="text-ink-3"><span className="tnum">{service.subServicesCount}</span> {service.subServicesCount === 1 ? "sub-service" : "sub-services"}</span>}
        </span>
      </span>
      <ArrowRight size={18} className={cx("shrink-0 text-ink-3", layout === "grid" && "self-end")} aria-hidden="true" />
    </Card>
  );
}

const UserServices = () => {
  const navigate = useNavigate();
  const { location, error: locationError } = useUserLocation();
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search, 250).trim().toLowerCase();
  const [sortBy, setSortBy] = useState("popular");
  const [radius, setRadius] = useState(15);
  const [onlyWithProviders, setOnlyWithProviders] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");
  const maxPriceQ = useDebouncedValue(maxPrice, 450);
  const [view, setView] = useState("grid");
  const [state, setState] = useState({ status: "loading", items: [] });
  const [mapProviders, setMapProviders] = useState({ status: "idle", items: [] });

  const load = useCallback(async () => {
    if (!location) return;
    setState((s) => ({ ...s, status: "loading" }));
    try {
      const res = await serviceAPI.getSeekerServices({ lat: location.lat, lng: location.lng, radius });
      if (res.success) setState({ status: "ready", items: (res.data || []).map(toService) });
      else setState({ status: "error", items: [] });
    } catch (e) {
      console.error("Error fetching services:", e);
      setState({ status: "error", items: [] });
    }
  }, [location, radius]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const max = parseFloat(maxPrice);
    const list = state.items.filter((s) => {
      if (query && !`${s.name} ${s.description || ""}`.toLowerCase().includes(query)) return false;
      if (onlyWithProviders && s.providerCount === 0) return false;
      if (max && s.minPrice && s.minPrice > max) return false;
      return true;
    });
    const sorters = {
      popular: (a, b) => b.providerCount - a.providerCount,
      "price-low": (a, b) => a.minPrice - b.minPrice,
      "price-high": (a, b) => b.maxPrice - a.maxPrice,
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(sorters[sortBy]);
  }, [state.items, query, sortBy, onlyWithProviders, maxPrice]);

  // Map view: load providers for the busiest categories only, once per radius/location.
  useEffect(() => {
    if (view !== "map" || !location || state.status !== "ready") return undefined;
    let alive = true;
    setMapProviders({ status: "loading", items: [] });
    const top = [...state.items].filter((s) => s.providerCount > 0).sort((a, b) => b.providerCount - a.providerCount).slice(0, 6);
    Promise.all(
      top.map((s) =>
        serviceAPI
          .getProvidersByService(s.id, { sortBy: "distance", lat: location.lat, lng: location.lng, radius, maxPrice: parseFloat(maxPriceQ) > 0 ? maxPriceQ : undefined })
          .then((r) => (Array.isArray(r.data) ? r.data : r.data?.providers || []).map((p) => ({ ...p, _serviceId: s.id, _serviceName: s.name })))
          .catch(() => [])
      )
    ).then((groups) => {
      if (!alive) return;
      const seen = new Set();
      const items = groups.flat().filter((p) => (seen.has(p._id) ? false : seen.add(p._id)));
      setMapProviders({ status: "ready", items });
    });
    return () => { alive = false; };
  }, [view, location, radius, maxPriceQ, state.status, state.items]);

  const open = useCallback((s) => navigate(`/user/explore?categoryId=${s.id}&serviceName=${encodeURIComponent(s.name)}`), [navigate]);
  const hasFilters = !!(search || onlyWithProviders || maxPrice || sortBy !== "popular");
  const reset = () => { setSearch(""); setOnlyWithProviders(false); setMaxPrice(""); setSortBy("popular"); };

  return (
    <div className="container-page py-6 sm:py-10">
      <SEO title="Find a service" noindex />
      <PageHeader
        title="Find a service"
        description="Browse categories, see typical prices and how many providers are near you."
      />

      {locationError && (
        <p role="status" className="mb-5 flex items-start gap-2 rounded-control bg-warning-soft px-4 py-3 text-sm text-warning">
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{locationError}
        </p>
      )}

      {/* Filters */}
      <div className="mb-6 rounded-card border border-line bg-surface p-4 shadow-xs">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <Input label="Search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Plumbing, painting..." iconLeft={<Search size={17} aria-hidden="true" />} />
          <Select label="Sort by" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
          <Select label="Distance" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
            {RADII.map((r) => <option key={r} value={r}>Within {r} km</option>)}
          </Select>
          <Input label="Max starting price" type="number" inputMode="numeric" min="0" step="100" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Any" />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={onlyWithProviders} onChange={(e) => setOnlyWithProviders(e.target.checked)} className="size-4" />
            Only categories with providers nearby
          </label>
          <div className="flex items-center gap-2">
            {hasFilters && <Button size="sm" variant="ghost" onClick={reset} iconLeft={<RotateCcw size={14} aria-hidden="true" />}>Reset</Button>}
            <div role="group" aria-label="Layout" className="flex rounded-control bg-surface-2 p-1">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setView(v.id)}
                  aria-pressed={view === v.id}
                  aria-label={v.label}
                  className={cx("grid size-9 place-items-center rounded-lg transition-colors cursor-pointer", view === v.id ? "bg-surface text-brand shadow-xs" : "text-ink-3 hover:text-ink")}
                >
                  <v.icon size={17} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="mb-4 text-sm text-ink-2" aria-live="polite">
        {state.status === "ready" && (
          <><span className="tnum font-semibold text-ink">{filtered.length}</span> categor{filtered.length === 1 ? "y" : "ies"}</>
        )}
      </p>

      {state.status === "loading" && (
        <div className={cx("grid gap-4", view !== "list" && "sm:grid-cols-2 lg:grid-cols-3")} aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40 w-full !rounded-card" />)}
        </div>
      )}

      {state.status === "error" && (
        <EmptyState
          icon={AlertCircle}
          title="We could not load services"
          description="This is usually a connection problem. Try again in a moment."
          action={<Button onClick={load} iconLeft={<RotateCcw size={16} aria-hidden="true" />}>Retry</Button>}
        />
      )}

      {state.status === "ready" && filtered.length === 0 && (
        <EmptyState
          icon={SearchX}
          title="No services match"
          description={hasFilters ? "Try removing a filter or widening the distance." : "No services are listed in your area yet."}
          action={hasFilters ? <Button variant="secondary" onClick={reset}>Clear filters</Button> : undefined}
        />
      )}

      {state.status === "ready" && filtered.length > 0 && view !== "map" && (
        <ul className={cx("grid gap-4", view === "grid" && "sm:grid-cols-2 lg:grid-cols-3")}>
          {filtered.map((s) => (
            <li key={s.id}><ServiceTile service={s} layout={view} onOpen={open} /></li>
          ))}
        </ul>
      )}

      {state.status === "ready" && view === "map" && (
        <div className="space-y-3">
          {mapProviders.status === "loading" && <Badge tone="brand">Loading providers on the map...</Badge>}
          {mapProviders.status === "ready" && mapProviders.items.length === 0 && (
            <p className="text-sm text-ink-2">No providers with a map location were found within {radius} km.</p>
          )}
          <Suspense fallback={<Skeleton className="h-[28rem] w-full !rounded-card" />}>
            <ProviderMap
              className="h-[65vh] min-h-[22rem]"
              providers={mapProviders.items}
              userLocation={location}
              onSelect={(p) => navigate(`/user/explore?categoryId=${p._serviceId}&serviceName=${encodeURIComponent(p._serviceName || "")}`)}
            />
          </Suspense>
          <p className="text-sm text-ink-3">Select a pin to see everyone offering that service.</p>
        </div>
      )}
    </div>
  );
};

export default UserServices;
