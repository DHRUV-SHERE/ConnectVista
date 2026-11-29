/**
 * Tiny in-memory TTL cache (single instance). No external infra.
 * Bounded so it can never grow without limit.
 */
const store = new Map();
const MAX_ENTRIES = 500;

const get = (key) => {
  const hit = store.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    store.delete(key);
    return undefined;
  }
  return hit.value;
};

const set = (key, value, ttlMs = 60 * 1000) => {
  if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value);
  store.set(key, { value, expires: Date.now() + ttlMs });
  return value;
};

const del = (key) => store.delete(key);
const clear = () => store.clear();

/** Express middleware: caches successful JSON GET responses for ttlMs. */
const cacheResponse = (ttlMs = 60 * 1000, visibility = 'public') => (req, res, next) => {
  if (req.method !== 'GET') return next();
  const key = `route:${req.originalUrl}`;
  const cached = get(key);
  if (cached !== undefined) {
    res.set('X-Cache', 'HIT');
    res.set('Cache-Control', `${visibility}, max-age=${Math.floor(ttlMs / 1000)}`);
    return res.status(200).json(cached);
  }
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode === 200) {
      set(key, body, ttlMs);
      res.set('X-Cache', 'MISS');
      res.set('Cache-Control', `${visibility}, max-age=${Math.floor(ttlMs / 1000)}`);
    }
    return originalJson(body);
  };
  next();
};

module.exports = { get, set, del, clear, cacheResponse };
