const winston = require('winston');

const isProd = process.env.NODE_ENV === 'production';

const redact = winston.format((info) => {
  // Never let obvious secrets land in logs
  const sensitive = /(password|token|secret|authorization|signature|api[_-]?key)/i;
  const scrub = (obj, depth = 0) => {
    if (!obj || typeof obj !== 'object' || depth > 3) return;
    for (const k of Object.keys(obj)) {
      if (sensitive.test(k)) obj[k] = '[REDACTED]';
      else scrub(obj[k], depth + 1);
    }
  };
  scrub(info);
  return info;
});

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || (isProd ? 'info' : 'debug'),
  format: winston.format.combine(
    redact(),
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    isProd
      ? winston.format.json()
      : winston.format.combine(
          winston.format.colorize(),
          winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
            const rest = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
            return `${timestamp} ${level}: ${stack || message}${rest}`;
          })
        )
  ),
  // Render/Vercel collect stdout; no file transports so it works on ephemeral disks
  transports: [new winston.transports.Console()]
});

module.exports = logger;
