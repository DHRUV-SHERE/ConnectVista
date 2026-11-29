const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const ALG = { algorithm: 'HS256' };

const generateTokens = (user) => {
  const accessToken = jwt.sign(
    { id: user._id, email: user.email, role: user.role, tv: user.tokenVersion || 0 },
    process.env.JWT_SECRET,
    { ...ALG, expiresIn: process.env.JWT_EXPIRES_IN || '1h' }
  );

  // jti makes every refresh token unique so rotation never yields identical strings
  const refreshToken = jwt.sign(
    { id: user._id, jti: crypto.randomBytes(16).toString('hex') },
    process.env.JWT_REFRESH_SECRET,
    { ...ALG, expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );

  return { accessToken, refreshToken };
};

const verifyAccessToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    return null;
  }
};

const verifyRefreshToken = (token) => {
  try {
    return jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    return null;
  }
};

/** Refresh tokens are stored hashed so a DB leak cannot be replayed. */
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

module.exports = { generateTokens, verifyAccessToken, verifyRefreshToken, hashToken };
