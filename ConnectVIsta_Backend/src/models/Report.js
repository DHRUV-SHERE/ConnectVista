const mongoose = require('mongoose');

/**
 * A complaint raised by a seeker or provider about a review, booking, provider or seeker.
 * Admins triage these in /api/admin/reports.
 */
const reportSchema = new mongoose.Schema({
  reporterUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reporterRole: { type: String, enum: ['seeker', 'provider'], required: true },
  targetType: { type: String, enum: ['review', 'booking', 'provider', 'seeker'], required: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
  // Provider / seeker that owns the target, so admins can see who the complaint is about
  againstUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reason: {
    type: String,
    enum: ['inappropriate', 'fake', 'abusive', 'spam', 'no-show', 'overcharge', 'poor-service', 'safety', 'other'],
    default: 'other'
  },
  details: { type: String, trim: true, maxlength: 1000 },
  status: { type: String, enum: ['open', 'resolved', 'dismissed'], default: 'open' },
  adminNote: { type: String, trim: true, maxlength: 1000 },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  resolvedAt: Date
}, { timestamps: true });

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reporterUserId: 1, createdAt: -1 });
// one open report per reporter per target
reportSchema.index({ reporterUserId: 1, targetType: 1, targetId: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });

module.exports = mongoose.model('Report', reportSchema);
