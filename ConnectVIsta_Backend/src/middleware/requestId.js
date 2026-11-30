const crypto = require('crypto');

/**
 * Correlation id for every request: reuses a sane inbound X-Request-Id (from a proxy / the client),
 * otherwise generates one. It is echoed in the X-Request-Id response header, attached to access
 * logs (morgan token :id) and included in error JSON so a support ticket can be traced to a log line.
 */
const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

const requestId = (req, res, next) => {
  const inbound = req.get('x-request-id');
  req.id = inbound && SAFE_ID.test(inbound) ? inbound : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
};

module.exports = requestId;
