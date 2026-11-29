const mongoose = require('mongoose');

const payoutRequestSchema = new mongoose.Schema({
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ServiceProvider',
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  bankDetails: {
    accountHolder: String,
    accountNumber: String,
    bankName: String,
    ifscCode: String
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed'],
    default: 'pending'
  },
  payoutDate: {
    type: Date
  },
  transactionReference: {
    type: String // To store bank transaction ID
  },
  remarks: {
    type: String
  },
  // Admin processing audit
  processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  processedAt: Date,
  // Set once funds were returned to pendingEarnings for a failed payout (idempotency guard)
  fundsReturned: { type: Boolean, default: false }
}, { timestamps: true });

payoutRequestSchema.index({ providerId: 1, createdAt: -1 });
payoutRequestSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('PayoutRequest', payoutRequestSchema);
