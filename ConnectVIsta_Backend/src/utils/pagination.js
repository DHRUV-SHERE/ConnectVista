/**
 * Parse ?page & ?limit safely. Always returns positive integers and caps limit.
 */
const parsePagination = (query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) => {
  let page = parseInt(query.page, 10);
  let limit = parseInt(query.limit, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;
  if (limit > maxLimit) limit = maxLimit;
  return { page, limit, skip: (page - 1) * limit };
};

/** Escape user input before embedding in a RegExp / $regex (prevents ReDoS & regex injection). */
const escapeRegex = (str = '') =>
  String(str)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .slice(0, 100);

module.exports = { parsePagination, escapeRegex };
