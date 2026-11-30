'use strict';
/**
 * Integration-test harness. SAFETY: only ever talks to the database named TEST_DB ('ConnectVista_test').
 * The URI is derived from MONGODB_TEST_URI, or from MONGODB_URI by swapping the database name.
 * All external services (Razorpay, Cloudinary, nodemailer, geocoding, any outbound http/https) are stubbed/blocked.
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
// TEST_DB_SUFFIX lets parallel runners use separate databases (ConnectVista_test_<suffix>)
const SUFFIX = (process.env.TEST_DB_SUFFIX || '').replace(/[^a-z0-9]/gi, '').slice(0, 12);
const TEST_DB = SUFFIX ? `ConnectVista_test_${SUFFIX}` : 'ConnectVista_test';
const REAL_DB = 'ConnectVista';

require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });

const URI_RE = /^(mongodb(?:\+srv)?:\/\/[^/]+)\/([^?]*)(\?.*)?$/;

const buildTestUri = () => {
  const explicit = process.env.MONGODB_TEST_URI;
  const src = explicit || process.env.MONGODB_URI;
  if (!src) throw new Error('Set MONGODB_TEST_URI (db ConnectVista_test) or MONGODB_URI');
  const m = src.match(URI_RE);
  if (!m) throw new Error('Unrecognised Mongo URI format');
  if (!explicit && m[2] === TEST_DB) return src; // already derived by the parent runner
  if (explicit) {
    if (m[2] !== TEST_DB) throw new Error(`MONGODB_TEST_URI must point at the database "${TEST_DB}"`);
    return explicit;
  }
  if (m[2] !== REAL_DB) throw new Error(`Cannot derive test URI: MONGODB_URI database is not "${REAL_DB}"`);
  return `${m[1]}/${TEST_DB}${m[3] || ''}`;
};

const TEST_URI = buildTestUri();

/* ----------------------------- process environment ----------------------------- */
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: TEST_URI,
  AUTO_INDEX: 'true',
  JWT_SECRET: 'test-access-secret-0123456789-abcdefghijklmnopqrstuvwxyz',
  JWT_REFRESH_SECRET: 'test-refresh-secret-9876543210-zyxwvutsrqponmlkjihgfedcba',
  JWT_EXPIRES_IN: '1h',
  JWT_REFRESH_EXPIRES_IN: '7d',
  RAZORPAY_KEY_ID: 'rzp_test_fakekey',
  RAZORPAY_KEY_SECRET: 'fake_key_secret_for_tests_only',
  RAZORPAY_WEBHOOK_SECRET: 'fake_webhook_secret_for_tests_only',
  RATE_LIMIT_GLOBAL: '1000000',
  ENABLE_DOCS: 'false',
  LOG_LEVEL: 'error',
  EMAIL_HOST: '',
  EMAIL_SERVICE: '',
  EMAIL_USER: '',
  EMAIL_PASSWORD: '',
  CLOUDINARY_CLOUD_NAME: 'stub',
  CLOUDINARY_API_KEY: 'stub',
  CLOUDINARY_API_SECRET: 'stub',
  GEMINI_API_KEY: '',
  GOOGLE_MAPS_API_KEY: ''
});
delete process.env.EXPOSE_RESET_TOKEN;
delete process.env.MONGODB_TEST_URI;

/* ------------------------ block all outbound http(s) ------------------------ */
const isLocal = (host) => !host || /^(127\.0\.0\.1|localhost|::1|\[::1\])(:\d+)?$/.test(String(host));
for (const mod of [http, https]) {
  const orig = mod.request;
  const guard = (args) => {
    const first = args[0];
    let host;
    if (typeof first === 'string') host = new URL(first).host;
    else if (first instanceof URL) host = first.host;
    else host = (first && (first.hostname || first.host)) || undefined;
    if (!isLocal(host)) throw new Error(`Blocked outbound request to ${host} during tests`);
  };
  mod.request = function (...args) { guard(args); return orig.apply(this, args); };
}

/* --------------------------------- stubs --------------------------------- */
const stubModule = (resolved, exports) => {
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports, children: [], paths: [] };
};

// Razorpay
const rpState = { orders: new Map(), payments: new Map(), refunds: [], seq: 0, refundFail: 0, fetchFail: 0 };
const razorpayMock = {
  orders: {
    async create(o) {
      const id = `order_T${++rpState.seq}${crypto.randomBytes(3).toString('hex')}`;
      const order = { id, amount: o.amount, currency: o.currency, receipt: o.receipt, notes: o.notes, status: 'created' };
      rpState.orders.set(id, order);
      return order;
    }
  },
  payments: {
    async fetch(id) {
      if (rpState.fetchFail > 0) { rpState.fetchFail--; const e = new Error('gateway down'); e.statusCode = 500; throw e; }
      const p = rpState.payments.get(id);
      if (!p) { const e = new Error('not found'); e.statusCode = 400; throw e; }
      return { ...p };
    },
    async refund(id, opts) {
      if (rpState.refundFail > 0) {
        rpState.refundFail--;
        const e = new Error('refund failed');
        e.error = { description: 'simulated refund failure' };
        throw e;
      }
      const p = rpState.payments.get(id);
      const r = { id: `rfnd_T${rpState.refunds.length + 1}`, payment_id: id, amount: opts && opts.amount };
      rpState.refunds.push(r);
      if (p) p.amount_refunded = (p.amount_refunded || 0) + ((opts && opts.amount) || 0);
      return r;
    }
  }
};
stubModule(require.resolve(path.join(ROOT, 'src/config/razorpay.js')), razorpayMock);

// Cloudinary + multer storage (no network, files discarded)
let uploadSeq = 0;
const stubStorage = {
  _handleFile(req, file, cb) {
    file.stream.on('data', () => {});
    file.stream.on('error', cb);
    file.stream.on('end', () =>
      cb(null, { path: `https://stub.invalid/verification/${Date.now()}-${++uploadSeq}-${file.originalname}`, filename: file.originalname })
    );
  },
  _removeFile(req, file, cb) { cb(null); }
};
stubModule(require.resolve(path.join(ROOT, 'src/config/cloudinary.js')), {
  cloudinary: { uploader: { destroy: async () => ({ result: 'ok' }) } },
  storage: stubStorage
});

// nodemailer: never opens a socket
const sentMail = [];
stubModule(require.resolve('nodemailer', { paths: [ROOT] }), {
  createTransport: () => ({ sendMail: async (m) => { sentMail.push(m); return { messageId: 'stub' }; } })
});

/* ---------------------------------- app ---------------------------------- */
const mongoose = require('mongoose');
const logger = require(path.join(ROOT, 'src/utils/logger'));
logger.transports.forEach((t) => { t.silent = true; });
const serverErrors = [];
const origErr = logger.error.bind(logger);
logger.error = (...a) => {
  serverErrors.push(a.map((x) => (x && x.message) || (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
  return origErr(...a);
};

const geocoding = require(path.join(ROOT, 'src/services/geocodingService'));
geocoding.getCoordinatesFromAddress = async () => ({ type: 'Point', coordinates: [77.5946, 12.9716] });

const emailService = require(path.join(ROOT, 'src/services/emailService'));
const emailState = { configured: false, sent: [], mail: [] };
emailService.isConfigured = () => emailState.configured;
emailService.sendPasswordResetEmail = async (m) => { emailState.sent.push(m); };
emailService.sendEmail = async (m) => { emailState.mail.push(m); };

fs.readdirSync(path.join(ROOT, 'src/models'))
  .filter((f) => f.endsWith('.js') && f !== 'index.js')
  .forEach((f) => require(path.join(ROOT, 'src/models', f)));

const guardDb = () => {
  const name = mongoose.connection.name || (mongoose.connection.db && mongoose.connection.db.databaseName);
  if (name !== TEST_DB) throw new Error(`SAFETY GUARD: connected database is "${name}", expected "${TEST_DB}"`);
};

let server = null;
let io = null;
let baseUrl = null;
const indexErrors = [];

const connect = async () => {
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 20000, autoIndex: true, maxPoolSize: 20 });
  }
  guardDb();
};

const serverVersion = async () => {
  guardDb();
  const info = await mongoose.connection.db.admin().buildInfo();
  return info.version;
};

const dropTestDb = async () => {
  await connect();
  guardDb();
  try {
    await mongoose.connection.db.dropDatabase();
  } catch (e) {
    // Some Atlas users hold readWrite only (no dropDatabase): drop every collection instead
    guardDb();
    const cols = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
    for (const c of cols) await mongoose.connection.db.dropCollection(c.name);
  }
};

const clearDocuments = async () => {
  guardDb();
  const cols = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
  await Promise.all(cols.map((c) => mongoose.connection.db.collection(c.name).deleteMany({})));
};

const start = async () => {
  await connect();
  await clearDocuments(); // every flow file starts from empty collections (indexes are kept)
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.init().catch((e) => indexErrors.push(`${m.modelName}: ${e.message}`)))
  );
  const app = require(path.join(ROOT, 'src/app'));
  server = http.createServer(app);
  io = require(path.join(ROOT, 'src/sockets')).createSocketServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  await require(path.join(ROOT, 'src/services/catalogService')).refreshCatalog();
  return baseUrl;
};

const stop = async () => {
  if (io) await new Promise((r) => io.close(r));
  else if (server) await new Promise((r) => server.close(r));
  io = null;
  server = null;
  await mongoose.disconnect();
};

/* ---------------------------------- http ---------------------------------- */
let ipSeq = 0;
const ipBase = crypto.randomInt(1, 250);
const randomIp = () => `10.${ipBase}.${(++ipSeq >> 8) & 255}.${ipSeq & 255}`;

const parseCookies = (res) => {
  const out = {};
  (res.headers.getSetCookie ? res.headers.getSetCookie() : []).forEach((c) => {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    out[pair.slice(0, i)] = pair.slice(i + 1);
  });
  return out;
};

/** api('POST','/api/x',{ token, body, cookies:{refreshToken}, raw, headers, form }) */
const api = async (method, url, opts = {}) => {
  const headers = { 'x-forwarded-for': opts.ip || randomIp(), ...(opts.headers || {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.cookies) headers.cookie = Object.entries(opts.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
  let body;
  if (opts.form) body = opts.form;
  else if (opts.raw !== undefined) { body = opts.raw; headers['content-type'] = 'application/json'; }
  else if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers['content-type'] = 'application/json'; }
  const res = await fetch(baseUrl + url, { method, headers, body });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: res.status, body: json, text, headers: res.headers, cookies: parseCookies(res) };
};

/* --------------------------------- factories --------------------------------- */
const User = mongoose.models.User;
const ServiceProvider = mongoose.models.ServiceProvider;
const ServiceSeeker = mongoose.models.ServiceSeeker;
const ProviderService = mongoose.models.ProviderService;
const { generateTokens } = require(path.join(ROOT, 'src/utils/jwtUtils'));
const bcrypt = require('bcryptjs');

const uid = () => crypto.randomBytes(4).toString('hex');
const phone = () => '9' + String(crypto.randomInt(0, 1e9)).padStart(9, '0');
const hash = (pw) => bcrypt.hashSync(pw, 4);
const PASSWORD = 'Passw0rd!test';

const tokenFor = async (userDoc) => {
  const fresh = await User.findById(userDoc._id).select('email role tokenVersion');
  return generateTokens(fresh).accessToken;
};

const makeAdmin = async () => {
  const user = await User.create({ email: `admin${uid()}@example.com`, phone: phone(), password: hash(PASSWORD), role: 'admin' });
  return { user, id: user._id.toString(), email: user.email, token: await tokenFor(user) };
};

const makeSeeker = async (extra = {}) => {
  const user = await User.create({ email: `seek${uid()}@example.com`, phone: phone(), password: hash(PASSWORD), role: 'seeker' });
  const profile = await ServiceSeeker.create({
    userId: user._id,
    name: extra.name || `Seeker ${uid()}`,
    gender: 'other',
    address: { street: '1 Main', city: 'Bengaluru', state: 'KA', pinCode: '560001' }
  });
  return { user, profile, id: user._id.toString(), profileId: profile._id.toString(), email: user.email, token: await tokenFor(user) };
};

const makeProvider = async (o = {}) => {
  const user = await User.create({ email: `prov${uid()}@example.com`, phone: phone(), password: hash(PASSWORD), role: 'provider' });
  const provider = await ServiceProvider.create({
    userId: user._id,
    name: o.name || `Provider ${uid()}`,
    businessName: o.businessName || `Biz ${uid()}`,
    businessAddress: {
      street: '2 Side', city: 'Bengaluru', state: 'KA', pinCode: '560002',
      coordinates: { type: 'Point', coordinates: [o.lng ?? 77.5946, o.lat ?? 12.9716] }
    },
    startingPrice: o.startingPrice ?? 200,
    experienceYears: o.experienceYears ?? 3,
    isVerified: o.verified !== false,
    verificationStatus: o.verified === false ? 'pending' : 'approved',
    walletBalance: o.walletBalance ?? 0,
    pendingEarnings: o.pendingEarnings ?? 0
  });
  if (o.service !== false) {
    await ProviderService.create({
      providerId: provider._id,
      mainService: { name: o.category || 'plumbing_water_services' },
      minPrice: o.minPrice ?? 300,
      maxPrice: o.maxPrice ?? 900,
      isAvailable: true
    });
  }
  return { user, provider, id: user._id.toString(), providerId: provider._id.toString(), email: user.email, token: await tokenFor(user) };
};

/* ------------------------------ razorpay helpers ------------------------------ */
const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const checkoutSig = (orderId, paymentId) => hmac(process.env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`);

/** Simulates the customer paying an order at Razorpay; returns the verify body. */
const pay = (orderId, { status = 'captured', amountPaise, currency = 'INR' } = {}) => {
  const order = rpState.orders.get(orderId);
  const paymentId = `pay_T${++rpState.seq}${crypto.randomBytes(3).toString('hex')}`;
  rpState.payments.set(paymentId, {
    id: paymentId, order_id: orderId, status, currency, amount: amountPaise ?? order.amount, amount_refunded: 0
  });
  return { razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: checkoutSig(orderId, paymentId) };
};

const webhook = async (orderId, paymentId, { amountPaise, event = 'payment.captured', secret } = {}) => {
  const order = rpState.orders.get(orderId);
  const payload = JSON.stringify({
    event,
    payload: { payment: { entity: { id: paymentId, order_id: orderId, amount: amountPaise ?? order.amount, currency: 'INR', status: 'captured' } } }
  });
  return api('POST', '/api/payments/webhook', {
    raw: payload,
    headers: { 'x-razorpay-signature': hmac(secret || process.env.RAZORPAY_WEBHOOK_SECRET, payload) }
  });
};

/** YYYY-MM-DD of (today in IST + n days) */
const day = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
  ROOT, TEST_DB, mongoose, api, start, stop, dropTestDb, connect, serverVersion, guardDb,
  makeAdmin, makeSeeker, makeProvider, tokenFor, PASSWORD, uid, phone, hash,
  rp: razorpayMock, rpState, pay, webhook, hmac, checkoutSig, day, sleep,
  emailState, sentMail, indexErrors,
  serverErrors: () => serverErrors.slice(),
  clearServerErrors: () => { serverErrors.length = 0; },
  baseUrlValue: () => baseUrl
};
