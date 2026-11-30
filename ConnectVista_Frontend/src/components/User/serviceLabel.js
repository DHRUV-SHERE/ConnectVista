import catalog from "../../data/services.json";

const BY_ID = new Map((catalog.serviceCategories || []).map((c) => [c.id, c.name]));

/** Providers store the category key (e.g. "plumbing_water_services"); show the catalog name instead. */
export function serviceLabel(value) {
  if (!value) return "";
  const v = typeof value === "string" ? value : value.name || "";
  if (BY_ID.has(v)) return BY_ID.get(v);
  return /^[a-z0-9]+(_[a-z0-9]+)+$/.test(v) ? v.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase()) : v;
}
