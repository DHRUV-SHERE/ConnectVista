import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { serviceAPI, getCurrentLocation } from "../../services/serviceAPI";

/** Returns `value` after it has stopped changing for `delay` ms. */
export function useDebouncedValue(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

const DEFAULT_LOCATION = { lat: 23.0225, lng: 72.5714 };
let locationPromise = null;

/**
 * Browser location, resolved once per session and shared between pages.
 * Falls back to a default city and reports `error` when permission is denied.
 */
export function useUserLocation() {
  const [state, setState] = useState({ location: null, error: null });
  useEffect(() => {
    let alive = true;
    if (!locationPromise) {
      locationPromise = getCurrentLocation()
        .then((location) => ({ location, error: null }))
        .catch(() => ({
          location: DEFAULT_LOCATION,
          error: "Location access is off, so results are centred on a default area.",
        }));
    }
    locationPromise.then((res) => alive && setState(res));
    return () => { alive = false; };
  }, []);
  return state;
}

/** Favourite providers for the signed-in seeker, with optimistic-free toggle + toasts. */
export function useFavorites() {
  const [ids, setIds] = useState(() => new Set());
  const busy = useRef(new Set());

  useEffect(() => {
    let alive = true;
    serviceAPI
      .getFavoriteProviders()
      .then((res) => {
        if (alive && res.success) setIds(new Set((res.data || []).map((f) => f.provider?.id).filter(Boolean)));
      })
      .catch((e) => console.error("Error fetching favorites:", e));
    return () => { alive = false; };
  }, []);

  const toggle = useCallback(async (providerId) => {
    if (!providerId || busy.current.has(providerId)) return;
    busy.current.add(providerId);
    try {
      const isFav = ids.has(providerId);
      const res = isFav
        ? await serviceAPI.removeFavoriteProvider(providerId)
        : await serviceAPI.addFavoriteProvider(providerId);
      if (res.success) {
        setIds((prev) => {
          const next = new Set(prev);
          if (isFav) next.delete(providerId); else next.add(providerId);
          return next;
        });
        toast.success(isFav ? "Removed from favourites" : "Saved to favourites");
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not update favourites");
    } finally {
      busy.current.delete(providerId);
    }
  }, [ids]);

  return { favorites: ids, toggleFavorite: toggle };
}
