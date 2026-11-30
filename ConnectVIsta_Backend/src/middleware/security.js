const rateLimit = require('express-rate-limit');

/* ----------------------------- CORS allowlist ----------------------------- */

const splitList = (v) =>
  (v || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const getAllowedOrigins = () => {
  const origins = [
    ...splitList(process.env.FRONTEND_URL),
    ...splitList(process.env.ADMIN_URL),
    ...splitList(process.env.CORS_ORIGINS)
  ];
  if (process.env.NODE_ENV !== 'production') {
    origins.push('http://localhost:5173', 'http://localhost:5174', 'http://127.0.0.1:5173', 'http://127.0.0.1:5174');
  }
  return [...new Set(origins)];
};

// Optional: allow Vercel preview deployments of YOUR projects only, e.g.
// ALLOW_VERCEL_PREVIEWS=connectvista   -> https://connectvista-git-foo-bar.vercel.app
const isAllowedVercelPreview = (origin) => {
  const prefixes = splitList(process.env.ALLOW_VERCEL_PREVIEWS);
  if (!prefixes.length) return false;
  try {
    const { protocol, hostname } = new URL(origin);
    if (protocol !== 'https:' || !hostname.endsWith('.vercel.app')) return false;
    return prefixes.some((p) => hostname === p + '.vercel.app' || hostname.startsWith(p + '-'));
  } catch (e) {
    return false;
  }
};

const isOriginAllowed = (origin) => {
  if (!origin) return true; // server-to-server, curl, Render health checks
  const normalized = origin.replace(/\/+$/, '');
  return getAllowedOrigins().includes(normalized) || isAllowedVercelPreview(normalized);
};

const corsOptions = {
  origin: (origin, cb) => cb(null, isOriginAllowed(origin)),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-Id'],
  exposedHeaders: ['X-Cache', 'RateLimit-Remaining', 'X-Request-Id'],
  maxAge: 600
};

/* ---------------------- NoSQL-injection / input sanitizer ----------------------
 * express-mongo-sanitize cannot assign to req.query on Express 5 (getter only),
 * so we sanitize body/params and re-define req.query as an own property.
 */
const isDangerousKey = (k) =>
  k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype';

const sanitizeValue = (val, depth = 0) => {
  if (depth > 10) return undefined;
  if (Array.isArray(val)) return val.map((v) => sanitizeValue(v, depth + 1));
  if (val && typeof val === 'object' && !(val instanceof Date) && !Buffer.isBuffer(val)) {
    const out = {};
    for (const key of Object.keys(val)) {
      if (isDangerousKey(key)) continue;
      out[key] = sanitizeValue(val[key], depth + 1);
    }
    return out;
  }
  return val;
};

const MAX_LIMIT = 100;

const sanitizeRequest = (req, res, next) => {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    req.body = sanitizeValue(req.body);
  }
  for (const k of Object.keys(req.params || {})) {
    if (typeof req.params[k] === 'string' && req.params[k].startsWith('$')) {
      return res.status(400).json({ success: false, message: 'Invalid request parameter' });
    }
  }
  const query = sanitizeValue({ ...req.query });
  // Query params must be scalars (or arrays): blocks ?role[$ne]=x style attacks
  for (const k of Object.keys(query)) {
    if (query[k] && typeof query[k] === 'object' && !Array.isArray(query[k])) delete query[k];
  }
  // Global pagination guard: cap limit, floor page
  if (query.limit !== undefined) {
    const l = parseInt(query.limit, 10);
    query.limit = String(Number.isFinite(l) && l > 0 ? Math.min(l, MAX_LIMIT) : 20);
  }
  if (query.page !== undefined) {
    const p = parseInt(query.page, 10);
    query.page = String(Number.isFinite(p) && p > 0 ? p : 1);
  }
  Object.defineProperty(req, 'query', { value: query, writable: true, configurable: true, enumerable: true });
  next();
};

/* ------------------------------- Rate limits ------------------------------- */

// Positive-integer env override with a default (invalid / zero / negative values fall back)
const envInt = (name, fallback) => {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const make = (opts) =>
  rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({ success: false, message: opts.message || 'Too many requests, please try again later.', requestId: req.id }),
    ...opts
  });

// Global safety net for /api
const globalLimiter = make({
  windowMs: 15 * 60 * 1000,
  limit: envInt('RATE_LIMIT_GLOBAL', 300),
  skip: (req) => req.path === '/health' || req.path === '/payments/webhook'
});

// Login: only failed attempts count toward the limit
const authLimiter = make({
  windowMs: 15 * 60 * 1000,
  limit: envInt('RATE_LIMIT_AUTH', 10),
  skipSuccessfulRequests: true,
  message: 'Too many attempts. Please try again in 15 minutes.'
});

// Registration
const signupLimiter = make({
  windowMs: 60 * 60 * 1000,
  limit: envInt('RATE_LIMIT_SIGNUP', 10),
  message: 'Too many accounts created from this IP. Please try again later.'
});

// forgot-password / reset / OTP style endpoints
const sensitiveLimiter = make({
  windowMs: 60 * 60 * 1000,
  limit: envInt('RATE_LIMIT_SENSITIVE', 5),
  message: 'Too many requests. Please try again in an hour.'
});

// Public forms (contact)
const publicFormLimiter = make({ windowMs: 60 * 60 * 1000, limit: envInt('RATE_LIMIT_PUBLIC_FORM', 10) });

// Payment order creation / verification
const paymentLimiter = make({ windowMs: 15 * 60 * 1000, limit: envInt('RATE_LIMIT_PAYMENT', 30) });

// AI proxy: costs money
const aiLimiter = make({
  windowMs: 60 * 1000,
  limit: envInt('RATE_LIMIT_AI_PER_MIN', 10),
  message: 'AI assistant is rate limited. Please wait a moment.'
});

// AI proxy daily cap per IP, on top of the per-minute limiter. Anonymous callers (public landing
// assistant) get the small cap; signed-in users a larger one. Env: AI_DAILY_LIMIT_ANON / AI_DAILY_LIMIT_USER.
const aiDailyLimiter = make({
  windowMs: 24 * 60 * 60 * 1000,
  limit: (req) =>
    req.user
      ? envInt('AI_DAILY_LIMIT_USER', 200)
      : envInt('AI_DAILY_LIMIT_ANON', 30),
  message: 'Daily AI assistant limit reached. Please try again tomorrow.'
});

module.exports = {
  corsOptions,
  isOriginAllowed,
  getAllowedOrigins,
  sanitizeRequest,
  globalLimiter,
  authLimiter,
  signupLimiter,
  sensitiveLimiter,
  publicFormLimiter,
  paymentLimiter,
  aiLimiter,
  aiDailyLimiter
};
