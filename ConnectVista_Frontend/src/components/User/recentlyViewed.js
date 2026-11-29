const KEY = "cv_recent_providers";
const MAX = 8;

export function getRecentlyViewed() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Remember a provider the seeker opened (stored locally, newest first). */
export function addRecentlyViewed(provider, extra = {}) {
  if (!provider?._id) return;
  const entry = {
    id: provider._id,
    name: provider.businessName || provider.name || "Provider",
    city: provider.businessAddress?.city || provider.location?.city || "",
    rating: provider.rating?.average || 0,
    price: provider.serviceDetails?.minPrice || provider.startingPrice || null,
    categoryId: extra.categoryId || null,
    serviceName: extra.serviceName || "",
    at: Date.now(),
  };
  try {
    const next = [entry, ...getRecentlyViewed().filter((p) => p.id !== entry.id)].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
}

export function clearRecentlyViewed() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
