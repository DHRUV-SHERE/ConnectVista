const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription' },
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking' },
  invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice' },
  type: {
    type: String,
    enum: ['subscription', 'booking', 'wallet_topup', 'invoice'],
    required: true
  },
  plan: { type: String },
  duration: { type: String, enum: ['monthly', 'yearly'] },
  amount: { type: Number, required: true },
  method: { type: String },
  status: { type: String, enum: ['success', 'failed', 'pending'], default: 'pending' },
  currency: { type: String, default: 'INR' },
  razorpayOrderId: { type: String },
  razorpayPaymentId: { type: String },
  razorpaySignature: { type: String },
  // Effect bookkeeping: 'claimed' = money verified, business effect not yet confirmed applied;
  // 'applied' = effect done. Documents without the field are legacy rows (treated as applied).
  effectState: { type: String, enum: ['claimed', 'applied'] },
  effectAppliedAt: Date,
  // Money was captured but the business effect could not be honoured (cancelled booking, already paid...)
  refundRequired: { type: Boolean, default: false },
  refundReason: String,
  refundStatus: { type: String, enum: ['processing', 'refunded', 'failed'] },
  refundId: String,
  refundedAt: Date,
  refundedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  refundNote: String,
  refundError: String,
  cardLast4: String,
  cardType: String,
  createdAt: { type: Date, default: Date.now }
});

paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ razorpayOrderId: 1 });
paymentSchema.index({ bookingId: 1 });
paymentSchema.index({ invoiceId: 1, status: 1 }, { sparse: true });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ refundRequired: 1, createdAt: -1 });
paymentSchema.index({ status: 1, effectState: 1 });
// A Razorpay payment id may only ever be applied once (replay protection)
paymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);

module.exports = mongoose.model('Payment', paymentSchema);
