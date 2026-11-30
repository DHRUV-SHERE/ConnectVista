import { useEffect, useRef, useState } from "react";
import { Crosshair } from "lucide-react";
import { Skeleton } from "../ui";

/**
 * Leaflet / OpenStreetMap provider map. Leaflet is loaded on demand so the
 * map code stays out of the main bundle. Markers call onSelect(provider).
 * Props: providers, userLocation {lat,lng}, onSelect, selectedId, className
 */
export default function ProviderMap({ providers, userLocation, onSelect, selectedId, className = "" }) {
  const el = useRef(null);
  const ctx = useRef({ L: null, map: null, layer: null });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; });

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let ro = null;
    const center = userLocation ? [userLocation.lat, userLocation.lng] : [23.0225, 72.5714];
    Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")])
      .then(([mod]) => {
        if (cancelled || !el.current) return;
        const L = mod.default || mod;
        const map = L.map(el.current, { scrollWheelZoom: false }).setView(center, 12);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap contributors",
          maxZoom: 19,
        }).addTo(map);
        ctx.current = { L, map, layer: L.layerGroup().addTo(map) };
        if (typeof ResizeObserver !== "undefined") {
          ro = new ResizeObserver(() => map.invalidateSize());
          ro.observe(el.current);
        }
        setReady(true);
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      ro?.disconnect();
      ctx.current.map?.remove();
      ctx.current = { L: null, map: null, layer: null };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync markers.
  useEffect(() => {
    const { L, map, layer } = ctx.current;
    if (!ready || !L) return;
    layer.clearLayers();
    const points = [];

    if (userLocation) {
      const icon = L.divIcon({
        className: "",
        html: '<span style="display:block;width:16px;height:16px;border-radius:9999px;background:var(--danger);border:3px solid var(--surface);box-shadow:0 0 0 2px var(--danger)"></span>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      L.marker([userLocation.lat, userLocation.lng], { icon, title: "Your location", keyboard: false }).addTo(layer);
      points.push([userLocation.lat, userLocation.lng]);
    }

    providers.forEach((p) => {
      const coords = p.businessAddress?.coordinates?.coordinates;
      if (!coords || coords.length !== 2) return;
      const [lng, lat] = coords; // GeoJSON order
      const active = p._id === selectedId;
      const free = p.isAvailable !== false;
      const size = active ? 24 : 18;
      const icon = L.divIcon({
        className: "",
        html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${free ? "var(--brand-solid)" : "var(--warning)"};border:3px solid var(--surface);box-shadow:var(--shadow-md)"></span>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });
      L.marker([lat, lng], { icon, title: p.businessName || p.name })
        .on("click", () => onSelectRef.current?.(p))
        .addTo(layer);
      points.push([lat, lng]);
    });

    if (points.length > 1) map.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
    else if (points.length === 1) map.setView(points[0], 13);
  }, [ready, providers, userLocation, selectedId]);

  return (
    <div className={`relative isolate overflow-hidden rounded-card border border-line bg-surface-2 ${className}`}>
      <div ref={el} className="size-full min-h-[22rem]" role="application" aria-label="Map of nearby providers" />
      {!ready && !failed && <Skeleton className="absolute inset-0 !rounded-none" />}
      {failed && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-ink-2">
          The map could not be loaded. Switch to list view to keep browsing.
        </p>
      )}
      <div className="pointer-events-none absolute bottom-7 left-3 z-[400] flex flex-col gap-1.5 rounded-control border border-line bg-surface/95 px-3 py-2 text-xs text-ink-2 shadow-sm">
        <span className="flex items-center gap-2"><Crosshair size={12} className="text-danger" aria-hidden="true" />You</span>
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-brand-solid" />Available</span>
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-warning" />Busy</span>
      </div>
    </div>
  );
}
