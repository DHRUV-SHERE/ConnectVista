const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema({
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ServiceProvider',
    required: true
  },
  plan: {
    type: String,
    enum: ['Basic', 'Professional', 'Business', 'Enterprise'],
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  duration: {
    type: String,
    enum: ['monthly', 'yearly'],
    required: true
  },
  status: {
    type: String,
    enum: ['active', 'cancelled', 'expired'],
    default: 'active'
  },
  paymentDetails: {
    transactionId: String,
    method: String,
    cardLast4: String,
    cardType: String,
    razorpayOrderId: String,
    razorpayPaymentId: String
  },
  startDate: {
    type: Date,
    default: Date.now
  },
  endDate: {
    type: Date,
    required: true
  },
  // Payment that created this subscription (idempotency key; unique when present)
  paymentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Payment'
  },
  autoRenew: {
    type: Boolean,
    default: false
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

subscriptionSchema.index({ providerId: 1 });
subscriptionSchema.index({ status: 1 });
subscriptionSchema.index({ providerId: 1, status: 1 });
subscriptionSchema.index({ status: 1, endDate: 1 });
subscriptionSchema.index({ createdAt: -1 });
subscriptionSchema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $type: 'objectId' } } });

const Subscription = mongoose.model('Subscription', subscriptionSchema);
module.exports = Subscription;
