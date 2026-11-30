const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  seekerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ServiceSeeker',
    required: true
  },
  
  providerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ServiceProvider',
    required: true
  },
  
  serviceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Service',
    required: true
  },
  // Denormalised display name (the Service document is often absent for catalog services)
  serviceName: { type: String, trim: true, maxlength: 150 },
  serviceCategory: { type: String, trim: true, maxlength: 100 },
  
  bookingDate: {
    type: Date,
    required: [true, 'Booking date is required']
  },
  
  // Calendar day of the booking in Asia/Kolkata ('YYYY-MM-DD'); with bookingTime ('HH:MM', zero padded)
  // it forms the slot key protected by the partial unique index below. Absent on legacy documents
  // until src/scripts/backfillSlotDates.js is run.
  slotDate: {
    type: String,
    match: [/^\d{4}-\d{2}-\d{2}$/, 'slotDate must be YYYY-MM-DD']
  },

  bookingTime: {
    type: String,
    required: [true, 'Booking time is required'],
    match: [/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, 'Please enter valid time in HH:MM format']
  },
  
  priority: {
    type: String,
    enum: ['normal', 'urgent'],
    default: 'normal'
  },
  
  // Service Address
  serviceAddress: {
    sameAsSeeker: {
      type: Boolean,
      default: true
    },
    street: String,
    city: String,
    state: String,
    pinCode: String,
    coordinates: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point'
      },
      coordinates: {
        type: [Number],
        default: [0, 0]
      }
    }
  },
  
  additionalNote: {
    type: String,
    trim: true,
    maxlength: [500, 'Note cannot exceed 500 characters']
  },
  // Pricing Details
  basePrice: {
    type: Number,
    required: [true, 'Base price is required'],
    min: [0, 'Price cannot be negative']
  },

  visitingCharge: {
    type: Number,
    default: 0,
    min: [0, 'Visiting charge cannot be negative']
  },

  extraCharge: {
    type: Number,
    default: 0,
    min: [0, 'Extra charge cannot be negative']
  },

  platformFee: {
    type: Number,
    default: 0,
    min: [0, 'Platform fee cannot be negative']
  },

  totalPrice: {
    type: Number,
    required: [true, 'Total price is required'],
    min: [0, 'Total price cannot be negative']
  },

  // Payment Status
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'refunded', 'partially-refunded', 'visiting-paid', 'fully-paid'],
    default: 'pending'
  },

  paymentMethod: {
    type: String,
    enum: ['stripe', 'razorpay', 'cash', 'bank-transfer', 'online'],
    default: 'stripe'
  },

  paymentId: String,

  // Amount of the visiting charge already collected online (credited against the invoice).
  // Independent of paymentStatus so later status changes can never lose the credit.
  visitingPaidAmount: {
    type: Number,
    default: 0,
    min: 0
  },

  // Booking Status
  status: {
    type: String,
    enum: [
      'pending',           // Initial state
      'accepted',          // Provider accepted
      'rejected',          // Provider rejected
      'confirmed',         // Seeker confirmed
      'in-progress',       // Work started
      'completed',         // Work completed
      'cancelled',         // Cancelled by either party
      'disputed'           // Dispute raised
    ],
    default: 'pending'
  },

  rejectionReason: String,

  // Audit trail of every status transition (appended by controllers; old docs are backfilled on read)
  statusHistory: [{
    _id: false,
    status: { type: String, required: true },
    at: { type: Date, default: Date.now },
    by: { type: String, enum: ['seeker', 'provider', 'admin', 'system'], default: 'system' },
    note: { type: String, maxlength: 500 }
  }],

  // Latest reschedule proposal (seeker -> provider)
  rescheduleRequest: {
    status: { type: String, enum: ['pending', 'accepted', 'rejected'] },
    proposedDate: Date,
    proposedTime: String,
    previousDate: Date,
    previousTime: String,
    reason: { type: String, maxlength: 500 },
    requestedAt: Date,
    respondedAt: Date,
    responseNote: { type: String, maxlength: 500 }
  },

  cancellationReason: String,
  
  cancelledBy: {
    type: String,
    enum: ['seeker', 'provider', 'system', 'admin']
  },
  
  // Completion Details
  completedAt: Date,
  
  finalWorkDetails: [{
    description: String,
    amount: Number
  }],

  invoiceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Invoice'
  },

  providerNotes: String,
  
  seekerFeedback: String,

  isReviewed: {
    type: Boolean,
    default: false
  },

  reviewReminderDate: Date,
  
  // Timestamps
  createdAt: {
    type: Date,
    default: Date.now
  },
  
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

// Indexes for efficient queries
bookingSchema.index({ seekerId: 1 });
bookingSchema.index({ providerId: 1 });
bookingSchema.index({ serviceId: 1 });
bookingSchema.index({ status: 1 });
bookingSchema.index({ bookingDate: 1 });
bookingSchema.index({ createdAt: -1 });
// Hot query paths: seeker/provider lists, slot-conflict checks, admin filters, active-booking checks
bookingSchema.index({ seekerId: 1, createdAt: -1 });
bookingSchema.index({ providerId: 1, status: 1, createdAt: -1 });
bookingSchema.index({ providerId: 1, bookingDate: 1, bookingTime: 1, status: 1 });
bookingSchema.index({ seekerId: 1, serviceId: 1, status: 1 });
bookingSchema.index({ paymentStatus: 1, status: 1 });
bookingSchema.index({ 'serviceAddress.coordinates': '2dsphere' });
// One active booking per provider slot. Partial: legacy docs without slotDate (and finished
// bookings) are ignored, so building the index cannot fail on historic duplicates. Needs MongoDB >= 6.0 ($in in partial filters).
bookingSchema.index(
  { providerId: 1, slotDate: 1, bookingTime: 1 },
  {
    unique: true,
    name: 'uniq_active_provider_slot',
    partialFilterExpression: {
      slotDate: { $exists: true },
      status: { $in: ['pending', 'accepted', 'confirmed', 'in-progress'] }
    }
  }
);
bookingSchema.index({ providerId: 1, bookingDate: -1 });
bookingSchema.index({ seekerId: 1, bookingDate: -1 });
bookingSchema.index({ providerId: 1, seekerId: 1 });
bookingSchema.index({ status: 1, createdAt: -1 });

const Booking = mongoose.model('Booking', bookingSchema);
module.exports = Booking;
