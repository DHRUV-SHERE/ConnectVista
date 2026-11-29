const AuditLog = require('../models/AuditLog');
const logger = require('../utils/logger');

const SECRET_KEY = /pass|token|secret|signature|otp/i;

const summarise = (body) => {
  const out = {};
  for (const [k, v] of Object.entries(body || {}).slice(0, 15)) {
    if (SECRET_KEY.test(k)) continue;
    out[k] = typeof v === 'string' ? v.slice(0, 200) : Array.isArray(v) ? `[${v.length} items]` : typeof v === 'object' && v !== null ? '[object]' : v;
  }
  return out;
};

/**
 * Records every state-changing /api/admin request (after the response is sent, so it never slows or fails the action).
 * Mount after auth(['admin']).
 */
const auditAdminActions = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const body = summarise(req.body);
  res.on('finish', () => {
    if (res.statusCode >= 400) return; // only record actions that took effect
    const route = req.route?.path || req.path;
    AuditLog.create({
      adminId: req.user?.id,
      adminEmail: req.user?.email,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      action: `${req.method} ${req.baseUrl}${route}`,
      targetId: req.params?.id,
      statusCode: res.statusCode,
      summary: body,
      ip: req.ip
    }).catch((e) => logger.warn('Audit log write failed', { error: e.message }));
  });
  next();
};

module.exports = { auditAdminActions };
