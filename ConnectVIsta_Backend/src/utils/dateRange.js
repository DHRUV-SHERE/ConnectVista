/**
 * Parse ?from & ?to (YYYY-MM-DD or full ISO) into a Mongo range object.
 * A date-only `to` is inclusive (end of that day, UTC). Invalid values are ignored.
 * Returns null when neither bound is usable, otherwise { $gte?, $lte? }.
 */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const parseBound = (value, endOfDay) => {
  if (!value || typeof value !== 'string') return null;
  const v = value.trim();
  const d = new Date(DATE_ONLY.test(v) ? `${v}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z` : v);
  return Number.isNaN(d.getTime()) ? null : d;
};

const parseDateRange = (query = {}) => {
  const from = parseBound(query.from, false);
  const to = parseBound(query.to, true);
  if (!from && !to) return null;
  const range = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  return range;
};

/** Apply the range to `filter[field]` (mutates and returns filter). */
const applyDateRange = (filter, query, field = 'createdAt') => {
  const range = parseDateRange(query);
  if (range) filter[field] = { ...(filter[field] || {}), ...range };
  return filter;
};

/** Standard pagination block. `totalPages` is an alias for older list endpoints. */
const buildPagination = (total, page, limit) => ({
  total,
  page,
  limit,
  pages: Math.ceil(total / limit),
  totalPages: Math.ceil(total / limit)
});

module.exports = { parseDateRange, applyDateRange, buildPagination };
