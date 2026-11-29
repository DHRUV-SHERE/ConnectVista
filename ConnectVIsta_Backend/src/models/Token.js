const mongoose = require('mongoose');

const tokenSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  refreshToken: {
    type: String,
    required: true,
  },
  userAgent: {
    type: String,
    required: true,
  },
  ipAddress: {
    type: String,
    required: true,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  // Rotation bookkeeping: set when the token has been exchanged for a new one (kept for reuse detection)
  usedAt: Date,
  replacedBy: String, // hash of the token that replaced this one
});

tokenSchema.index({ userId: 1 });
tokenSchema.index({ refreshToken: 1 });
// Auto-delete expired tokens 
tokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 604800 });

const Token = mongoose.model('Token', tokenSchema);
module.exports = Token;