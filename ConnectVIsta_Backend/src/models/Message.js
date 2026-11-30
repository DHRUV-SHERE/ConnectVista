const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  bookingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
    required: true
  },
  senderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  receiverId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  // may be empty only when the message carries at least one attachment
  message: {
    type: String,
    required: function () { return !(this.attachments && this.attachments.length); },
    trim: true,
    default: ''
  },
  attachments: [{
    _id: false,
    fileUrl: { type: String, match: /^https:\/\//i },
    fileType: String,
    fileName: String,
    size: Number
  }],
  isRead: {
    type: Boolean,
    default: false
  },
  readAt: {
    type: Date
  },
  // set when the receiver had a live socket at send time, or on their next socket connect
  deliveredAt: {
    type: Date
  },
  // client-generated id: makes a retried POST /chat/send idempotent
  clientId: {
    type: String,
    maxlength: 64
  }
}, {
  timestamps: true
});

// Indexes for faster queries
messageSchema.index({ bookingId: 1, createdAt: 1 });
messageSchema.index({ senderId: 1, receiverId: 1 });
messageSchema.index({ receiverId: 1, isRead: 1 });
messageSchema.index({ receiverId: 1, deliveredAt: 1 });
messageSchema.index({ senderId: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });

const Message = mongoose.model('Message', messageSchema);

module.exports = Message;
