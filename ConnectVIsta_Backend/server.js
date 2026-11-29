const http = require('http');

// app.js loads dotenv first
const app = require('./src/app');
const connectDB = require('./src/config/db');
const { disconnectDB } = require('./src/config/db');
const logger = require('./src/utils/logger');
const { createSocketServer } = require('./src/sockets');

/* ----------------------------- Environment checks ----------------------------- */
const isProd = process.env.NODE_ENV === 'production';
const required = ['JWT_SECRET', 'JWT_REFRESH_SECRET'];
if (isProd) required.push('MONGODB_URI');
const missing = required.filter((k) => !process.env[k]);
if (missing.length) {
  logger.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}
if (isProd && (process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET)) {
  logger.warn('JWT_SECRET should be >= 32 chars and different from JWT_REFRESH_SECRET');
}
if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
  logger.warn('Razorpay keys not set: payment endpoints will fail');
}
if (isProd && !process.env.RAZORPAY_WEBHOOK_SECRET) {
  logger.warn('RAZORPAY_WEBHOOK_SECRET not set: /api/payments/webhook is disabled');
}

/* ------------------------------- HTTP + Socket.IO ------------------------------- */
const server = http.createServer(app);
// Slightly above typical LB idle timeouts (Render: 60s) to avoid sporadic 502s
server.keepAliveTimeout = 65 * 1000;
server.headersTimeout = 66 * 1000;

const io = createSocketServer(server);

/* ---------------------------------- Startup ---------------------------------- */
const PORT = process.env.PORT || 5000;
let stopCron = null;

const start = async () => {
  await connectDB();
  // merge admin-managed catalog entries into the static catalog (best effort)
  require('./src/services/catalogService').refreshCatalog();
  server.listen(PORT, '0.0.0.0', () => {
    logger.info(`Server listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
    try {
      const { startSubscriptionCron } = require('./src/services/subscriptionCron');
      stopCron = startSubscriptionCron();
    } catch (error) {
      logger.warn('Subscription cron disabled', { error: error.message });
    }
  });
};

/* ------------------------------- Graceful shutdown ------------------------------- */
let shuttingDown = false;
const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received: shutting down gracefully`);

  const force = setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
  force.unref();

  try {
    if (typeof stopCron === 'function') stopCron();
    io.close();
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    logger.info('Shutdown complete');
    process.exit(0);
  } catch (error) {
    logger.error('Error during shutdown', { error: error.message });
    process.exit(1);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { reason: (reason && reason.message) || String(reason) });
});
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.message, stack: error.stack });
  shutdown('uncaughtException');
});

start();
