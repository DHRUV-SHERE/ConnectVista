const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ServiceProvider = require('../models/ServiceProvider');
const logger = require('../utils/logger');

const extractToken = (req) => {
  const header = req.headers.authorization;
  if (header && /^Bearer\s+/i.test(header)) {
    return header.replace(/^Bearer\s+/i, '').trim();
  }
  return req.cookies?.accessToken || req.cookies?.token || null;
};

/**
 * Authentication + role authorization.
 *   auth()                 -> any authenticated, active user
 *   auth(['provider'])     -> only providers   (a bare string 'admin' also works)
 *
 * Role is always taken from the database, never trusted from the token payload.
 * req.user = { id, _id, email, role, providerProfile? }  (id/_id are strings)
 */
const auth = (roles = []) => {
  const allowed = [].concat(roles || []).filter(Boolean);

  return async (req, res, next) => {
    try {
      const token = extractToken(req);
      if (!token) {
        return res.status(401).json({ success: false, message: 'No token, authorization denied' });
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

      const user = await User.findById(decoded.id).select('email role isActive tokenVersion').lean();
      if (!user) {
        return res.status(401).json({ success: false, message: 'User not found' });
      }
      // "Logout all devices" bumps tokenVersion; access tokens issued before that are rejected
      if ((decoded.tv || 0) !== (user.tokenVersion || 0)) {
        return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
      }
      if (user.isActive === false) {
        return res.status(401).json({ success: false, message: 'Account is deactivated' });
      }

      req.user = {
        id: user._id.toString(),
        _id: user._id.toString(),
        email: user.email,
        role: user.role
      };

      if (user.role === 'provider') {
        const provider = await ServiceProvider.findOne({ userId: user._id })
          .select('isVerified verificationStatus')
          .lean();
        if (provider) {
          req.user.providerProfile = {
            isVerified: provider.isVerified,
            verificationStatus: provider.verificationStatus,
            providerId: provider._id
          };
        }
      }

      if (allowed.length > 0 && !allowed.includes(user.role)) {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Insufficient permissions.'
        });
      }

      next();
    } catch (error) {
      if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
        return res.status(401).json({ success: false, message: 'Invalid token' });
      }
      if (error.name === 'TokenExpiredError') {
        return res.status(401).json({ success: false, message: 'Token expired' });
      }
      logger.error('Auth middleware error', { error: error.message });
      return res.status(500).json({ success: false, message: 'Server error in authentication' });
    }
  };
};

/**
 * Optional auth: attaches req.user when a valid token is present, never rejects.
 */
const optionalAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) return next();
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const user = await User.findById(decoded.id).select('email role isActive tokenVersion').lean();
    if (user && user.isActive !== false && (decoded.tv || 0) === (user.tokenVersion || 0)) {
      req.user = { id: user._id.toString(), _id: user._id.toString(), email: user.email, role: user.role };
    }
  } catch (_) {
    /* ignore - anonymous */
  }
  next();
};

module.exports = auth;
module.exports.optionalAuth = optionalAuth;
module.exports.extractToken = extractToken;
