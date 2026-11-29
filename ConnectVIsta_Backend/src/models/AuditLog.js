const mongoose = require('mongoose');

/** Immutable record of every state-changing admin action. */
const auditLogSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  adminEmail: String,
  method: String,
  path: String,
  action: String, // e.g. "PATCH /users/:id/status"
  targetId: String,
  statusCode: Number,
  summary: mongoose.Schema.Types.Mixed, // small, secret-free subset of the request body
  ip: String,
  createdAt: { type: Date, default: Date.now }
});
auditLogSchema.index({ createdAt: -1 });
// keep a year of history
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 365 * 24 * 3600 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
