const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/, 'Please enter a valid email']
  },
  phone: {
    type: String,
    required: [true, 'Phone number is required'],
    trim: true
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters'],
    select: false
  },
  role: {
    type: String,
    enum: ['seeker', 'provider', 'admin'],
    required: [true, 'Role is required'],
    default: 'seeker'
  },
  isActive: {
    type: Boolean,
    default: true
  },
  isEmailVerified: {
    type: Boolean,
    default: false
  },
  lastLogin: {
    type: Date
  },
  deletedAt: { type: Date },
  // Bumped on "logout all devices": access tokens carry the version they were issued under
  tokenVersion: {
    type: Number,
    default: 0
  },
  notificationPreferences: {
    channels: {
      inApp: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      push: { type: Boolean, default: true },
      sms: { type: Boolean, default: false }
    },
    categories: {
      booking: { type: Boolean, default: true },
      payment: { type: Boolean, default: true },
      review: { type: Boolean, default: true },
      chat: { type: Boolean, default: true },
      promotion: { type: Boolean, default: false }
    }
  },
  // E-mail change in progress: the login e-mail only changes after the link sent to pendingEmail is opened
  pendingEmail: { type: String, lowercase: true, trim: true },
  emailChangeToken: { type: String, select: false },
  emailChangeExpires: { type: Date, select: false },
  resetPasswordToken: { type: String, select: false },
  resetPasswordExpires: { type: Date, select: false },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// SIMPLIFIED: Remove pre-save middleware completely
// We'll handle password hashing in the controller

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  try {
    return await bcrypt.compare(candidatePassword, this.password);
  } catch (error) {
    require('../utils/logger').error('Password comparison error', { error: error.message });
    return false;
  }
};

// Remove sensitive data from JSON response
userSchema.set('toJSON', {
  transform: function(doc, ret) {
    delete ret.password;
    delete ret.__v;
    return ret;
  }
});

userSchema.set('toObject', {
  transform: function(doc, ret) {
    delete ret.password;
    delete ret.__v;
    return ret;
  }
});

userSchema.index({ role: 1, isActive: 1, createdAt: -1 });
userSchema.index({ phone: 1 });
userSchema.index({ email: 1, createdAt: -1 });
userSchema.index({ resetPasswordToken: 1 }, { sparse: true });
userSchema.index({ emailChangeToken: 1 }, { sparse: true });

const User = mongoose.model('User', userSchema);
module.exports = User;