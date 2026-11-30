/**
 * Account self-service: profile/contact edits, e-mail change, session list, data export,
 * account deletion, seeker saved addresses and provider time-off (holiday) calendar.
 */
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const emailService = require('../services/emailService');
const transactionalEmail = require('../services/transactionalEmail');
const User = require('../models/User');
const ServiceSeeker = require('../models/ServiceSeeker');
const ServiceProvider = require('../models/ServiceProvider');
const ProviderSchedule = require('../models/ProviderSchedule');
const ProviderService = require('../models/ProviderService');
const ProviderSupportRequest = require('../models/ProviderSupportRequest');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const Token = require('../models/Token');
const Notification = require('../models/Notification');
const FavoriteServiceProvider = require('../models/FavouriteServiceProvider');
const Report = require('../models/Report');
const catchAsync = require('../utils/catchAsync');
const logger = require('../utils/logger');
const { hashToken } = require('../utils/jwtUtils');
const { revokeUserSessions } = require('../services/sessionService');
const { todayKeyIST } = require('../utils/slots');

const ACTIVE_BOOKING = ['pending', 'accepted', 'confirmed', 'in-progress'];
const fail = (res, status, message) => res.status(status).json({ success: false, message });

/* ------------------------------ profile / contact ------------------------------ */

/**
 * PUT /api/settings/profile  body { name?, phone?, businessName?, businessLocation? }
 * Works for seekers and providers (phone lives on the User, the rest on the role profile).
 */
exports.updateAccountProfile = catchAsync(async (req, res) => {
  const { name, phone, businessName, businessLocation } = req.body;
  if (phone !== undefined) await User.updateOne({ _id: req.user.id }, { $set: { phone } });

  if (req.user.role === 'seeker') {
    const set = {};
    if (name) set.name = name;
    if (businessLocation) set['address.street'] = businessLocation;
    if (Object.keys(set).length) await ServiceSeeker.updateOne({ userId: req.user.id }, { $set: set });
  } else if (req.user.role === 'provider') {
    const set = {};
    if (name) set.name = name;
    if (businessName) set.businessName = businessName;
    if (businessLocation) set['businessAddress.street'] = businessLocation;
    if (Object.keys(set).length) await ServiceProvider.updateOne({ userId: req.user.id }, { $set: set });
  }
  const user = await User.findById(req.user.id).select('email phone').lean();
  res.json({ success: true, message: 'Profile updated successfully', data: { user } });
});

/**
 * PUT /api/settings/email  body { email, password } - re-authenticates, then starts the e-mail change.
 * With an e-mail provider configured the login e-mail stays unchanged until the link sent to the NEW
 * address is opened (POST /api/auth/verify-email); `data.pendingEmail` reports the request.
 * Without a provider (local development) the change is applied immediately and marked unverified.
 */
exports.changeEmail = catchAsync(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findById(req.user.id).select('+password email');
  if (!user) return fail(res, 404, 'User not found');
  if (!(await user.comparePassword(password))) return fail(res, 400, 'Password is incorrect');
  if (email === user.email) return fail(res, 400, 'That is already your e-mail address');
  if (await User.exists({ email, _id: { $ne: user._id } })) return fail(res, 409, 'That e-mail is already in use');

  if (!emailService.isConfigured()) {
    user.email = email;
    user.isEmailVerified = false;
    user.pendingEmail = undefined;
    user.emailChangeToken = undefined;
    user.emailChangeExpires = undefined;
    await user.save();
    return res.json({ success: true, message: 'E-mail updated', data: { email: user.email, pendingEmail: null, verificationSent: false } });
  }

  const token = crypto.randomBytes(32).toString('hex');
  user.pendingEmail = email;
  user.emailChangeToken = crypto.createHash('sha256').update(token).digest('hex');
  user.emailChangeExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save();

  const profile =
    req.user.role === 'provider'
      ? await ServiceProvider.findOne({ userId: user._id }).select('name').lean()
      : await ServiceSeeker.findOne({ userId: user._id }).select('name').lean();
  // fire-and-forget: a mail outage must not fail the request
  transactionalEmail.emailChangeVerification({ to: email, name: profile && profile.name, token });
  res.json({
    success: true,
    message: `We sent a confirmation link to ${email}. Your login e-mail changes once you open it.`,
    data: { email: user.email, pendingEmail: email, verificationSent: true }
  });
});

/**
 * POST /api/auth/verify-email  body { token } (public: the link is opened from the e-mail).
 * Applies the pending e-mail change and marks the address verified.
 */
exports.verifyEmailChange = catchAsync(async (req, res) => {
  const hashed = crypto.createHash('sha256').update(req.body.token).digest('hex');
  const user = await User.findOne({ emailChangeToken: hashed, emailChangeExpires: { $gt: new Date() } }).select(
    '+emailChangeToken +emailChangeExpires email pendingEmail'
  );
  if (!user || !user.pendingEmail) return fail(res, 400, 'This confirmation link is invalid or has expired');
  if (await User.exists({ email: user.pendingEmail, _id: { $ne: user._id } })) {
    return fail(res, 409, 'That e-mail is already in use');
  }
  user.email = user.pendingEmail;
  user.isEmailVerified = true;
  user.pendingEmail = undefined;
  user.emailChangeToken = undefined;
  user.emailChangeExpires = undefined;
  try {
    await user.save();
  } catch (err) {
    if (err && err.code === 11000) return fail(res, 409, 'That e-mail is already in use');
    throw err;
  }
  res.json({ success: true, message: 'E-mail confirmed. Use it the next time you sign in.', data: { email: user.email } });
});

/* ---------------------------------- sessions ---------------------------------- */

/** GET /api/auth/sessions - signed-in devices (rotated-out refresh tokens are not sessions). */
exports.listSessions = catchAsync(async (req, res) => {
  const presented = req.cookies?.refreshToken ? hashToken(req.cookies.refreshToken) : null;
  const tokens = await Token.find({ userId: req.user.id, usedAt: { $exists: false }, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({
    success: true,
    data: tokens.map((t) => ({
      id: t._id,
      device: t.userAgent,
      ip: t.ipAddress,
      createdAt: t.createdAt,
      current: !!presented && t.refreshToken === presented
    }))
  });
});

/** DELETE /api/auth/sessions/:id - sign one device out (its refresh token dies; access tokens expire shortly). */
exports.revokeSession = catchAsync(async (req, res) => {
  const out = await Token.deleteOne({ _id: req.params.id, userId: req.user.id });
  if (!out.deletedCount) return fail(res, 404, 'Session not found');
  res.json({ success: true, message: 'Session signed out' });
});

/* ------------------------------- data export / delete ------------------------------- */

/** GET /api/settings/download-data - JSON export of everything the platform stores about the caller. */
exports.downloadData = catchAsync(async (req, res) => {
  const user = await User.findById(req.user.id).select('-password -resetPasswordToken -resetPasswordExpires').lean();
  if (!user) return fail(res, 404, 'User not found');
  const data = { exportedAt: new Date().toISOString(), account: user };

  if (user.role === 'seeker') {
    const seeker = await ServiceSeeker.findOne({ userId: user._id }).lean();
    data.profile = seeker;
    if (seeker) {
      const [bookings, reviews, favourites] = await Promise.all([
        Booking.find({ seekerId: seeker._id }).sort({ createdAt: -1 }).limit(1000).lean(),
        Review.find({ seekerId: seeker._id }).lean(),
        FavoriteServiceProvider.find({ seekerId: seeker._id }).lean()
      ]);
      Object.assign(data, { bookings, reviews, favourites });
    }
  } else if (user.role === 'provider') {
    const provider = await ServiceProvider.findOne({ userId: user._id }).select('-appliedPaymentIds').lean();
    data.profile = provider;
    if (provider) {
      const [bookings, reviews, services, schedule] = await Promise.all([
        Booking.find({ providerId: provider._id }).sort({ createdAt: -1 }).limit(1000).lean(),
        Review.find({ providerId: provider._id }).lean(),
        ProviderService.find({ providerId: provider._id }).lean(),
        ProviderSchedule.findOne({ providerId: provider._id }).lean()
      ]);
      Object.assign(data, { bookings, reviews, services, schedule });
    }
  }
  const [notifications, supportRequests, reports] = await Promise.all([
    Notification.find({ userId: user._id }).sort({ createdAt: -1 }).limit(500).lean(),
    ProviderSupportRequest.find({ requesterUserId: user._id }).lean(),
    Report.find({ reporterUserId: user._id }).lean()
  ]);
  Object.assign(data, { notifications, supportRequests, reports });

  res.set('Content-Disposition', 'attachment; filename="connectvista-data.json"');
  res.json({ success: true, data });
});

/**
 * DELETE /api/settings/account  body { password }
 * Soft-deletes: personal data on the User is anonymised, sessions are revoked, a provider stops being listed.
 * Bookings/invoices/reviews stay (financial and counterpart records) but no longer resolve to a login.
 * Refused while there are open bookings or unwithdrawn provider money.
 */
exports.deleteAccount = catchAsync(async (req, res) => {
  const { password } = req.body;
  const user = await User.findById(req.user.id).select('+password email role');
  if (!user) return fail(res, 404, 'User not found');
  if (user.role === 'admin') return fail(res, 403, 'Admin accounts cannot be deleted here');
  if (!(await user.comparePassword(password))) return fail(res, 400, 'Password is incorrect');

  let provider = null;
  let seeker = null;
  if (user.role === 'provider') {
    provider = await ServiceProvider.findOne({ userId: user._id });
    if (provider && ((provider.walletBalance || 0) > 0 || (provider.pendingEarnings || 0) > 0)) {
      return fail(res, 409, 'Withdraw your wallet balance and pending earnings before deleting your account');
    }
  } else {
    seeker = await ServiceSeeker.findOne({ userId: user._id });
  }
  const bookingQuery = provider ? { providerId: provider._id } : seeker ? { seekerId: seeker._id } : null;
  if (bookingQuery && (await Booking.exists({ ...bookingQuery, status: { $in: ACTIVE_BOOKING } }))) {
    return fail(res, 409, 'You have bookings in progress. Complete or cancel them before deleting your account');
  }

  const tag = String(user._id);
  await User.updateOne({ _id: user._id }, {
    $set: {
      isActive: false,
      deletedAt: new Date(),
      email: `deleted+${tag}@deleted.invalid`,
      phone: '0000000000',
      password: await bcrypt.hash(`${tag}${Date.now()}${Math.random()}`, 10)
    }
  });
  if (provider) {
    await ServiceProvider.updateOne({ _id: provider._id }, { $set: { isVerified: false, verificationStatus: 'rejected' } });
    await ProviderSchedule.updateOne({ providerId: provider._id }, { $set: { isAvailable: false } });
  }
  if (seeker) await FavoriteServiceProvider.deleteMany({ seekerId: seeker._id });
  await Notification.deleteMany({ userId: user._id });
  await revokeUserSessions(user._id);
  logger.info('Account deleted by owner', { userId: tag, role: user.role });
  res.clearCookie('refreshToken', { path: '/api/auth' });
  res.json({ success: true, message: 'Your account has been deleted' });
});

/* ------------------------------- seeker saved addresses ------------------------------- */

const MAX_ADDRESSES = 10;
const loadSeeker = async (req, res) => {
  const seeker = await ServiceSeeker.findOne({ userId: req.user.id });
  if (!seeker) fail(res, 404, 'Seeker profile not found');
  return seeker;
};
const normaliseDefault = (seeker, keepId) => {
  if (!seeker.savedAddresses.length) return;
  const wanted = keepId ? seeker.savedAddresses.find((a) => String(a._id) === String(keepId)) : null;
  const def = wanted || seeker.savedAddresses.find((a) => a.isDefault) || seeker.savedAddresses[0];
  seeker.savedAddresses.forEach((a) => { a.isDefault = a === def; });
};

exports.listAddresses = catchAsync(async (req, res) => {
  const seeker = await loadSeeker(req, res);
  if (!seeker) return;
  res.json({ success: true, data: seeker.savedAddresses });
});

exports.addAddress = catchAsync(async (req, res) => {
  const seeker = await loadSeeker(req, res);
  if (!seeker) return;
  if (seeker.savedAddresses.length >= MAX_ADDRESSES) return fail(res, 400, `You can save up to ${MAX_ADDRESSES} addresses`);
  seeker.savedAddresses.push({ ...req.body, isDefault: !!req.body.isDefault || seeker.savedAddresses.length === 0 });
  const added = seeker.savedAddresses[seeker.savedAddresses.length - 1];
  normaliseDefault(seeker, added.isDefault ? added._id : null);
  await seeker.save();
  res.status(201).json({ success: true, message: 'Address saved', data: seeker.savedAddresses });
});

exports.updateAddress = catchAsync(async (req, res) => {
  const seeker = await loadSeeker(req, res);
  if (!seeker) return;
  const addr = seeker.savedAddresses.id(req.params.id);
  if (!addr) return fail(res, 404, 'Address not found');
  Object.assign(addr, req.body);
  normaliseDefault(seeker, req.body.isDefault ? addr._id : null);
  await seeker.save();
  res.json({ success: true, message: 'Address updated', data: seeker.savedAddresses });
});

exports.deleteAddress = catchAsync(async (req, res) => {
  const seeker = await loadSeeker(req, res);
  if (!seeker) return;
  const addr = seeker.savedAddresses.id(req.params.id);
  if (!addr) return fail(res, 404, 'Address not found');
  addr.deleteOne();
  normaliseDefault(seeker);
  await seeker.save();
  res.json({ success: true, message: 'Address removed', data: seeker.savedAddresses });
});

/* -------------------------------- provider time off -------------------------------- */

const providerId = async (req, res) => {
  const p = await ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean();
  if (!p) fail(res, 404, 'Provider profile not found');
  return p?._id;
};

/** GET /api/profile/provider/time-off -> upcoming days off (past days are dropped from the response). */
exports.getTimeOff = catchAsync(async (req, res) => {
  const id = await providerId(req, res);
  if (!id) return;
  const s = await ProviderSchedule.findOne({ providerId: id }).select('timeOff').lean();
  const today = todayKeyIST();
  const days = (s?.timeOff || []).filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  res.json({ success: true, data: days });
});

/**
 * PUT /api/profile/provider/time-off  body { days: [{date:'YYYY-MM-DD', reason?}] }  (replaces the list, max 120 future days)
 * Existing pending/accepted bookings on those days are NOT cancelled; the response lists them in `conflicts`.
 */
exports.setTimeOff = catchAsync(async (req, res) => {
  const id = await providerId(req, res);
  if (!id) return;
  const today = todayKeyIST();
  const seen = new Set();
  const days = req.body.days
    .filter((d) => d.date >= today && !seen.has(d.date) && seen.add(d.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const schedule = await ProviderSchedule.findOneAndUpdate(
    { providerId: id },
    { $set: { timeOff: days, updatedAt: new Date() } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  const conflicts = days.length
    ? await Booking.find({ providerId: id, status: { $in: ACTIVE_BOOKING }, slotDate: { $in: days.map((d) => d.date) } })
        .select('slotDate bookingTime status').lean()
    : [];
  res.json({ success: true, message: 'Time off saved', data: schedule.timeOff, conflicts });
});
