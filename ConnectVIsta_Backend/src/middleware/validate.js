const Joi = require('joi');

const objectId = Joi.string().hex().length(24);
const str = (max = 200) => Joi.string().trim().max(max);

/**
 * validate(schema, source)  -> Express middleware.
 * Unknown keys are stripped from req.body (defends against mass assignment),
 * values are coerced, and a 400 with a readable list of problems is returned.
 */
const validate = (schema, source = 'body', options = {}) => (req, res, next) => {
  const { value, error } = schema.validate(req[source] || {}, {
    abortEarly: false,
    stripUnknown: options.stripUnknown !== false,
    convert: true
  });
  if (error) {
    return res.status(400).json({
      success: false,
      message: error.details[0].message.replace(/"/g, ''),
      errors: error.details.map((d) => ({ field: d.path.join('.'), message: d.message.replace(/"/g, '') }))
    });
  }
  if (source === 'body') req.body = value;
  else Object.defineProperty(req, source, { value, writable: true, configurable: true });
  next();
};

/** Reject malformed ObjectIds in route params before they reach Mongoose. */
const validateParams = (names = ['id']) => (req, res, next) => {
  for (const n of names) {
    if (req.params[n] !== undefined && !/^[a-f\d]{24}$/i.test(req.params[n])) {
      return res.status(400).json({ success: false, message: `Invalid ${n}` });
    }
  }
  next();
};

/**
 * Collapse array / nested-object query params (?status=a&status=b, ?status[$ne]=x) to their first
 * scalar value so controllers can safely use them in filters (otherwise Mongoose throws a CastError -> 500).
 */
const scalarQuery = (req, _res, next) => {
  const clean = {};
  for (const [key, value] of Object.entries(req.query || {})) {
    let v = value;
    if (Array.isArray(v)) v = v[0];
    if (v !== null && typeof v === 'object') continue; // nested object: drop
    clean[key] = v;
  }
  Object.defineProperty(req, 'query', { value: clean, writable: true, configurable: true });
  next();
};

const email = Joi.string().trim().lowercase().email().max(254);
const password = Joi.string().min(6).max(128);
const phone = Joi.string()
  .trim()
  .pattern(/^[+\d][\d\s-]{6,17}$/)
  .messages({ 'string.pattern.base': 'Invalid phone number' });

const razorpayFields = {
  razorpayOrderId: str(64).required(),
  razorpayPaymentId: str(64).required(),
  razorpaySignature: str(128).required()
};

const schemas = {
  signup: Joi.object({
    email: email.required(),
    phone: phone.required(),
    password: password.required(),
    role: Joi.string().valid('seeker', 'provider').required(),
    name: str(100).allow(''),
    gender: Joi.string().valid('male', 'female', 'other').allow(''),
    businessName: str(150).allow(''),
    description: str(1000).allow(''),
    street: str(200).allow(''),
    city: str(100).allow(''),
    state: str(100).allow(''),
    pinCode: str(10).allow(''),
    address: Joi.alternatives(str(300), Joi.object().unknown(true)).allow(''),
    profileImage: str(500).allow(''),
    experienceYears: Joi.number().min(0).max(80),
    startingPrice: Joi.number().min(0).max(1000000),
    emergencyCharge: Joi.number().min(0).max(1000000),
    extraChargeNote: str(500).allow(''),
    languages: Joi.array().items(str(50)).max(20),
    service: Joi.object().unknown(true).allow(null),
    subServices: Joi.array().items(Joi.alternatives(str(150), Joi.object().unknown(true))).max(100),
    customService: Joi.object().unknown(true).allow(null),
    latitude: Joi.number().allow(null, ''),
    longitude: Joi.number().allow(null, ''),
    selectedServices: Joi.array().items(Joi.any()).max(100),
    selectedSubServices: Joi.array().items(Joi.any()).max(200)
  }),

  login: Joi.object({
    email: email.required(),
    password: Joi.string().max(128).required(),
    role: Joi.string().valid('seeker', 'provider', 'admin')
  }),

  forgotPassword: Joi.object({ email: email.required() }),

  resetPassword: Joi.object({
    token: Joi.string().hex().length(64).required(),
    password: password.required()
  }),

  changePassword: Joi.object({
    currentPassword: Joi.string().max(128).required(),
    newPassword: password.required()
  }),

  createBooking: Joi.object({
    providerId: objectId.required(),
    serviceId: objectId.allow(null, ''),
    bookingDate: Joi.date().iso().required(),
    bookingTime: Joi.string()
      .pattern(/^([01]?\d|2[0-3]):[0-5]\d$/)
      .required(),
    priority: Joi.string().valid('normal', 'urgent').default('normal'),
    serviceAddress: Joi.object({
      sameAsSeeker: Joi.boolean(),
      street: str(300).allow(''),
      city: str(100).allow(''),
      state: str(100).allow(''),
      pinCode: str(10).allow('')
    }),
    additionalNote: str(1000).allow(''),
    contactPhone: phone.allow('')
  }),

  reason: Joi.object({ reason: str(500).allow('') }),

  reschedule: Joi.object({
    bookingDate: Joi.date().iso().required(),
    bookingTime: Joi.string()
      .pattern(/^([01]?\d|2[0-3]):[0-5]\d$/)
      .required(),
    reason: str(500).allow('')
  }),
  rescheduleRespond: Joi.object({
    action: Joi.string().valid('accept', 'reject').required(),
    note: str(500).allow('')
  }),

  notificationPreferences: Joi.object({
    channels: Joi.object({
      inApp: Joi.boolean(),
      email: Joi.boolean(),
      push: Joi.boolean(),
      sms: Joi.boolean()
    }),
    categories: Joi.object({
      booking: Joi.boolean(),
      payment: Joi.boolean(),
      review: Joi.boolean(),
      chat: Joi.boolean(),
      promotion: Joi.boolean()
    })
  }).or('channels', 'categories'),
  completeBooking: Joi.object({ providerNotes: str(1000).allow('') }),

  razorpayVerify: Joi.object(razorpayFields),

  subscriptionOrder: Joi.object({
    plan: Joi.string().valid('Basic', 'Professional', 'Business', 'Enterprise').required(),
    duration: Joi.string().valid('monthly', 'yearly').required(),
    isPreSubscription: Joi.boolean().default(false)
  }),

  // plan/duration are accepted for backward compat but ignored: the server uses what was stored on the order
  subscriptionVerify: Joi.object({
    plan: Joi.string().valid('Basic', 'Professional', 'Business', 'Enterprise'),
    duration: Joi.string().valid('monthly', 'yearly'),
    isPreSubscription: Joi.boolean(),
    ...razorpayFields
  }),

  topupOrder: Joi.object({ amount: Joi.number().min(1).max(100000).required() }),
  topupVerify: Joi.object({ amount: Joi.number(), ...razorpayFields }),

  bankDetails: Joi.object({
    accountHolder: str(100).required(),
    accountNumber: Joi.string()
      .trim()
      .pattern(/^\d{6,20}$/)
      .required(),
    bankName: str(100).required(),
    ifscCode: Joi.string()
      .trim()
      .uppercase()
      .pattern(/^[A-Z]{4}0[A-Z0-9]{6}$/)
      .required()
  }),

  generateInvoice: Joi.object({
    bookingId: objectId.required(),
    paymentMethod: Joi.string().valid('cash', 'online').required(),
    items: Joi.array()
      .items(
        Joi.object({
          description: str(200).required(),
          amount: Joi.number().min(0).max(1000000).required()
        })
      )
      .min(1)
      .max(50)
      .required()
  }),

  createReview: Joi.object({
    bookingId: objectId.required(),
    rating: Joi.number().integer().min(1).max(5).required(),
    reviewText: str(2000).allow('')
  }),

  reviewReply: Joi.object({ replyText: str(1000).min(1).required() }),

  sendMessage: Joi.object({
    bookingId: objectId.required(),
    message: str(2000).allow('').default(''),
    clientId: str(64),
    attachments: Joi.array()
      .items(
        Joi.object({
          fileUrl: Joi.string().uri({ scheme: ['https'] }).max(500).required(),
          fileType: Joi.string().valid('image/jpeg', 'image/png', 'image/webp', 'application/pdf').required(),
          fileName: str(200),
          size: Joi.number().integer().min(0).max(20 * 1024 * 1024)
        })
      )
      .max(5)
  }).custom((v, helpers) => (v.message || (v.attachments && v.attachments.length) ? v : helpers.message('Message text or an attachment is required'))),

  addFavorite: Joi.object({ providerId: objectId.required() }),
  bulkFavorites: Joi.object({ providerIds: Joi.array().items(objectId).max(100).required() }),

  contact: Joi.object({
    name: str(100).required(),
    email: email.required(),
    phone: phone.allow(''),
    subject: str(200).required(),
    message: str(3000).required()
  }),

  contactUpdate: Joi.object({
    status: Joi.string().valid('pending', 'reviewed', 'resolved'),
    adminNotes: str(2000).allow('')
  }),

  supportCreate: Joi.object({
    title: str(200).required(),
    description: str(3000).required(),
    category: Joi.string().valid('technical', 'billing', 'account', 'booking', 'verification', 'other'),
    priority: Joi.string().valid('low', 'medium', 'high', 'urgent'),
    attachments: Joi.array().items(Joi.object().unknown(true)).max(5)
  }),

  supportUpdate: Joi.object({
    status: Joi.string().valid('open', 'in-progress', 'resolved', 'closed'),
    adminNotes: str(2000).allow('')
  }),

  globalSettings: Joi.object({
    commissionPercentage: Joi.number().min(0).max(100),
    minPayoutAmount: Joi.number().min(0).max(1000000),
    visitingFee: Joi.number().min(0).max(100000)
  }),

  userStatus: Joi.object({ isActive: Joi.boolean().required() }),

  refundPayment: Joi.object({ note: str(500).allow('') }),

  payoutUpdate: Joi.object({
    // 'processed' is accepted as an alias of 'completed'
    status: Joi.string().valid('processing', 'completed', 'processed', 'failed').required(),
    note: str(500).allow(''),
    transactionReference: str(100).allow('')
  }),

  bulkUserStatus: Joi.object({
    ids: Joi.array().items(objectId).min(1).max(100).unique().required(),
    isActive: Joi.boolean().required(),
    reason: str(500).allow('')
  }),

  bulkVerification: Joi.object({
    ids: Joi.array().items(objectId).min(1).max(100).unique().required(),
    status: Joi.string().valid('approved', 'rejected').required(),
    reason: str(1000).allow('', null).when('status', { is: 'rejected', then: Joi.string().trim().min(3).required() })
  }),

  verificationDocUpdate: Joi.object({
    status: Joi.string().valid('approved', 'rejected').required(),
    reason: str(1000).allow('', null).when('status', { is: 'rejected', then: Joi.string().trim().min(3).required() })
  }),

  reviewFlag: Joi.object({ reason: str(500).allow('') }),
  reviewHide: Joi.object({ reason: str(500).allow('') }),

  adminServiceCreate: Joi.object({
    name: str(150).min(2).required(),
    category: str(100).min(2).required(),
    description: str(500).allow(''),
    icon: str(200).allow(''),
    isActive: Joi.boolean()
  }),
  adminServiceUpdate: Joi.object({
    name: str(150).min(2),
    category: str(100).min(2),
    description: str(500).allow(''),
    icon: str(200).allow(''),
    isActive: Joi.boolean()
  }).min(1),

  verificationUpdate: Joi.object({
    status: Joi.string().valid('pending', 'approved', 'rejected').required(),
    reason: str(1000).allow('', null)
  }),

  seekerLocation: Joi.object({
    latitude: Joi.number().min(-90).max(90).required(),
    longitude: Joi.number().min(-180).max(180).required()
  }),

  accountProfile: Joi.object({
    name: str(100).min(2),
    phone,
    businessName: str(150).min(2),
    businessLocation: str(200).allow('')
  }).min(1),
  verifyEmail: Joi.object({ token: Joi.string().hex().length(64).required() }),
  changeEmail: Joi.object({ email: email.required(), password: Joi.string().max(128).required() }),
  deleteAccount: Joi.object({ password: Joi.string().max(128).required() }),
  savedAddress: Joi.object({
    label: str(40),
    street: str(200).required(),
    city: str(80).required(),
    state: str(80).required(),
    pinCode: str(10).required(),
    isDefault: Joi.boolean()
  }),
  savedAddressUpdate: Joi.object({
    label: str(40),
    street: str(200),
    city: str(80),
    state: str(80),
    pinCode: str(10),
    isDefault: Joi.boolean()
  }).min(1),
  timeOff: Joi.object({
    days: Joi.array()
      .items(Joi.object({ date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(), reason: str(120).allow('') }))
      .max(120)
      .required()
  }),
  broadcast: Joi.object({
    audience: Joi.string().valid('all', 'seekers', 'providers').required(),
    title: str(100).min(3).required(),
    message: str(500).min(3).required(),
    actionUrl: str(200).pattern(/^\//).allow('')
  }),
  serviceRequestReview: Joi.object({
    status: Joi.string().valid('approved', 'rejected').required(),
    note: str(500).allow('')
  }),
  createReport: Joi.object({
    targetType: Joi.string().valid('review', 'booking', 'provider', 'seeker').required(),
    targetId: objectId.required(),
    reason: Joi.string().valid('inappropriate', 'fake', 'abusive', 'spam', 'no-show', 'overcharge', 'poor-service', 'safety', 'other').default('other'),
    details: str(1000).allow('')
  }),
  reportUpdate: Joi.object({
    status: Joi.string().valid('open', 'resolved', 'dismissed'),
    adminNote: str(1000).allow(''),
    hideReview: Joi.boolean()
  }).min(1),

  // Lenient profile-edit guards: known fields are type/length checked (so a wrong type is a 400, not a
  // Mongoose cast 500); unknown keys pass through untouched because the controllers whitelist what they read.
  seekerProfileUpdate: Joi.object({
    name: str(100).allow(''),
    gender: Joi.string().valid('male', 'female', 'other', ''),
    address: Joi.alternatives(str(300), Joi.object().unknown(true)).allow(''),
    city: str(100).allow(''),
    state: str(100).allow(''),
    pinCode: str(10).allow(''),
    profileImage: str(500).allow(''),
    preferences: Joi.object().unknown(true)
  }).unknown(true),
  providerProfileUpdate: Joi.object({
    businessName: str(150).allow(''),
    description: str(1000).allow(''),
    businessAddress: Joi.object().unknown(true),
    experienceYears: Joi.number().min(0).max(80),
    languages: Joi.array().items(str(50).allow('')).max(20),
    startingPrice: Joi.number().min(0).max(1000000),
    emergencyCharge: Joi.number().min(0).max(1000000),
    extraChargeNote: str(500).allow(''),
    service: Joi.object().unknown(true).allow(null),
    subServices: Joi.array().max(100),
    customService: Joi.object().unknown(true).allow(null),
    services: Joi.array().max(100),
    schedule: Joi.object().unknown(true)
  }).unknown(true),
  authProfileUpdate: Joi.object({
    name: str(100),
    gender: Joi.string().valid('male', 'female', 'other'),
    address: Joi.object().unknown(true),
    profileImage: str(500).allow(''),
    businessName: str(150),
    description: str(1000).allow(''),
    experienceYears: Joi.number().min(0).max(80),
    languages: Joi.array().items(str(50)).max(20),
    startingPrice: Joi.number().min(0).max(1000000),
    emergencyCharge: Joi.number().min(0).max(1000000),
    extraChargeNote: str(500).allow('')
  }).unknown(true),

  payoutRequest: Joi.object({ amount: Joi.number().positive().max(10000000) }),

  aiChat: Joi.object({
    message: Joi.string().trim().min(1).max(2000).required(),
    history: Joi.array()
      .items(
        Joi.object({
          role: Joi.string().valid('user', 'assistant', 'model').required(),
          content: Joi.string().max(2000).required()
        })
      )
      .max(20),
    context: Joi.string().trim().max(500).allow('')
  })
};

module.exports = { validate, validateParams, scalarQuery, schemas, Joi, objectId };
