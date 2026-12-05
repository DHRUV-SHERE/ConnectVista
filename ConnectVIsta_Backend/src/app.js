const dotenv = require('dotenv');
dotenv.config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const mongoose = require('mongoose');
const swaggerUi = require('swagger-ui-express');

const logger = require('./utils/logger');
const swaggerSpec = require('./config/swagger');
const { corsOptions, sanitizeRequest, globalLimiter } = require('./middleware/security');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const requestId = require('./middleware/requestId');

const app = express();

// Render / Vercel / any reverse proxy: trust the first hop so req.ip & rate limits use the real client IP
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(requestId);

/* ---------------------------- Health (before everything) ---------------------------- */
// Lightweight liveness probe for Render (no DB hit)
app.get('/healthz', (req, res) => res.status(200).send('ok'));

// Keep-alive ping for an external cron (e.g. cron-job.org every 10 min) so the
// Render free instance never idles out. GET and HEAD, no DB hit, tiny body, never cached.
app.all('/api/keepalive', (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).set('Allow', 'GET, HEAD').end();
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ status: 'alive', uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() });
});

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
app.get('/api/health', (req, res) => {
  const state = mongoose.connection.readyState;
  const healthy = state === 1;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'OK' : 'DEGRADED',
    service: 'ConnectVista API',
    timestamp: new Date().toISOString(),
    uptime: Math.round(process.uptime()),
    database: DB_STATES[state] || 'unknown'
  });
});

/* ------------------------------- API docs (own CSP) ------------------------------- */
if (process.env.ENABLE_DOCS !== 'false') {
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { customSiteTitle: 'ConnectVista API Docs' }));
  app.get('/api/docs.json', (req, res) => res.json(swaggerSpec));
}

/* --------------------------------- Security & perf --------------------------------- */
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // API is consumed cross-origin from Vercel
    contentSecurityPolicy: {
      useDefaults: true,
      directives: { 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] }
    },
    referrerPolicy: { policy: 'no-referrer' }
  })
);
app.use(cors(corsOptions));
app.use(compression());

morgan.token('id', (req) => req.id);
if (process.env.NODE_ENV !== 'test') {
  app.use(
    morgan(process.env.NODE_ENV === 'production' ? ':id :remote-addr ":method :url" :status :res[content-length] - :response-time ms' : ':id :method :url :status :response-time ms', {
      stream: { write: (msg) => logger.info(msg.trim()) },
      skip: (req) => req.path === '/healthz' || req.path === '/api/health' || req.path === '/api/keepalive'
    })
  );
}

// Body parsers with size limits. rawBody is kept ONLY for the Razorpay webhook signature check.
app.use(
  express.json({
    limit: '1mb',
    verify: (req, res, buf) => {
      if (req.originalUrl.startsWith('/api/payments/webhook')) req.rawBody = buf;
    }
  })
);
app.use(express.urlencoded({ extended: true, limit: '100kb', parameterLimit: 100 }));
app.use(cookieParser());

// NoSQL-injection sanitizer + pagination clamp (Express 5 safe)
app.use(sanitizeRequest);

// Global rate limit for the API
app.use('/api', globalLimiter);

/* ----------------------------------- Routes ----------------------------------- */
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/admin', require('./routes/admin_routes'));
app.use('/api/verification', require('./routes/verificationRoutes'));
app.use('/api/profile', require('./routes/providerProfileRoutes'));
app.use('/api/seeker', require('./routes/seekerProfileRoutes'));
app.use('/api/seeker', require('./routes/seekerServiceRoutes'));
app.use('/api/service-catalog', require('./routes/serviceRoutes'));
app.use('/api/bookings', require('./routes/bookingRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/settings', require('./routes/settingsRoutes'));
app.use('/api/subscriptions', require('./routes/subscriptionRoutes'));
app.use('/api/reviews', require('./routes/reviewRoutes'));
app.use('/api/wallet', require('./routes/walletRoutes'));
app.use('/api/invoices', require('./routes/invoiceRoutes'));
app.use('/api/chat', require('./routes/chatRoutes'));
app.use('/api/favorites', require('./routes/favouriteRoutes'));
app.use('/api/contact', require('./routes/contactRoutes'));
app.use('/api/support', require('./routes/supportRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/ai', require('./routes/aiRoutes'));

// 404 (Express 5: app.use without a path matches everything that fell through)
app.use(notFound);

// Central error handler: no stack traces / internals in responses
app.use(errorHandler);

module.exports = app;
