const mongoose = require('mongoose');

const invoiceSchema = new mongoose.Schema({
  invoiceNumber: {
    type: String,
    unique: true
  },
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
    required: true
  },
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ServiceProvider',
    required: true
  },
  seekerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ServiceSeeker',
    required: true
  },
  items: [{
    description: { type: String, required: true },
    amount: { type: Number, required: true }
  }],
  visitingCharge: {
    type: Number,
    default: 0
  },
  subTotal: {
    type: Number,
    required: true
  },
  platformFee: {
    type: Number,
    required: true // 2% of grand total
  },
  grandTotal: {
    type: Number,
    required: true
  },
  netEarnings: {
    type: Number, // grandTotal - platformFee
    required: true
  },
  paymentMethod: {
    type: String,
    enum: ['cash', 'online'],
    required: true
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'refunded'],
    default: 'pending'
  },
  // Part of the grand total already collected online as the booking's upfront visiting payment
  visitingPaidAmount: { type: Number, default: 0 },
  // What the customer still owes (cash: what the provider collects; online: the Razorpay amount)
  amountDue: { type: Number },
  // Payment that settled an online invoice (idempotency for the settlement effect)
  paidByPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
  invoiceDate: {
    type: Date,
    default: Date.now
  },
  pdfUrl: {
    type: String
  }
}, { timestamps: true });

// Generate unique invoice number before saving
const generateInvoiceNumber = function(doc) {
  if (!doc.invoiceNumber) {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    // time + crypto-random suffix: collision-safe under concurrency (unique index is the backstop)
    const suffix = require('crypto').randomBytes(4).toString('hex').toUpperCase();
    doc.invoiceNumber = `CV-${year}${month}-${suffix}`;
  }
};

invoiceSchema.pre('validate', function(next) {
  generateInvoiceNumber(this);
  if (typeof next === 'function') next();
});

invoiceSchema.pre('save', function(next) {
  generateInvoiceNumber(this);
  if (typeof next === 'function') next();
});

invoiceSchema.index({ providerId: 1, createdAt: -1 });
invoiceSchema.index({ seekerId: 1, createdAt: -1 });
invoiceSchema.index({ bookingId: 1 }, { unique: true });
invoiceSchema.index({ providerId: 1, paymentStatus: 1 });

module.exports = mongoose.model('Invoice', invoiceSchema);
