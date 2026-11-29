const mongoose = require('mongoose');

const walletTransactionSchema = new mongoose.Schema({
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ServiceProvider',
    required: true
  },
  type: {
    type: String,
    enum: ['topup', 'commission_deduction', 'online_earning', 'payout', 'payout_reversal', 'refund'],
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  balanceAfter: {
    type: Number,
    required: true
  },
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking'
  },
  invoiceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Invoice'
  },
  description: {
    type: String
  },
  // Payment that produced this ledger row (idempotency key for online credits)
  paymentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Payment'
  },
  status: {
    type: String,
    enum: ['pending', 'success', 'failed'],
    default: 'success'
  },
  transactionDate: {
    type: Date,
    default: Date.now
  }
}, { timestamps: true });

walletTransactionSchema.index({ providerId: 1, createdAt: -1 });
walletTransactionSchema.index({ bookingId: 1 }, { sparse: true });
// One ledger row per (payment, type): replays / retries can never double-record a credit
walletTransactionSchema.index(
  { paymentId: 1, type: 1 },
  { unique: true, partialFilterExpression: { paymentId: { $type: 'objectId' } } }
);

module.exports = mongoose.model('WalletTransaction', walletTransactionSchema);
