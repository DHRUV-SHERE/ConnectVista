/**
 * Reports / complaints: seekers and providers flag reviews, bookings or the other party; admins triage them.
 */
const Report = require('../models/Report');
const Review = require('../models/Review');
const Booking = require('../models/Booking');
const ServiceSeeker = require('../models/ServiceSeeker');
const ServiceProvider = require('../models/ServiceProvider');
const catchAsync = require('../utils/catchAsync');
const cache = require('../utils/cache');
const { parsePagination, escapeRegex } = require('../utils/pagination');
const { buildPagination, applyDateRange } = require('../utils/dateRange');
const { createNotification, notifyAdmins } = require('../services/notificationService');
const { recalcProviderRating } = require('../services/ratingService');

const fail = (res, status, message) => res.status(status).json({ success: false, message });

/** Resolve the caller's profile id for the role */
const callerProfile = async (req) => {
  if (req.user.role === 'seeker') return ServiceSeeker.findOne({ userId: req.user.id }).select('_id userId').lean();
  return ServiceProvider.findOne({ userId: req.user.id }).select('_id userId').lean();
};

/**
 * Work out whether the caller may report the target and who the report is about.
 * Returns { againstUserId } or { error:[status,message] }.
 */
const resolveTarget = async (req, targetType, targetId) => {
  const me = await callerProfile(req);
  if (!me) return { error: [404, 'Profile not found'] };
  const isSeeker = req.user.role === 'seeker';

  if (targetType === 'review') {
    const review = await Review.findById(targetId).select('seekerId providerId').lean();
    if (!review) return { error: [404, 'Review not found'] };
    // Only the provider being reviewed may report a review; seekers cannot report their own
    if (isSeeker || String(review.providerId) !== String(me._id)) return { error: [403, 'Only the reviewed provider can report this review'] };
    const seeker = await ServiceSeeker.findById(review.seekerId).select('userId').lean();
    return { againstUserId: seeker?.userId };
  }
  if (targetType === 'booking') {
    const booking = await Booking.findById(targetId).select('seekerId providerId').lean();
    if (!booking) return { error: [404, 'Booking not found'] };
    const mine = isSeeker ? String(booking.seekerId) === String(me._id) : String(booking.providerId) === String(me._id);
    if (!mine) return { error: [403, 'You can only report your own bookings'] };
    const other = isSeeker
      ? await ServiceProvider.findById(booking.providerId).select('userId').lean()
      : await ServiceSeeker.findById(booking.seekerId).select('userId').lean();
    return { againstUserId: other?.userId };
  }
  if (targetType === 'provider') {
    if (!isSeeker) return { error: [403, 'Only customers can report a provider'] };
    const provider = await ServiceProvider.findById(targetId).select('userId').lean();
    if (!provider) return { error: [404, 'Provider not found'] };
    // must have booked them (prevents drive-by harassment reports)
    if (!(await Booking.exists({ seekerId: me._id, providerId: provider._id }))) return { error: [403, 'You can only report providers you have booked'] };
    return { againstUserId: provider.userId };
  }
  // seeker
  if (isSeeker) return { error: [403, 'Only providers can report a customer'] };
  const seeker = await ServiceSeeker.findById(targetId).select('userId').lean();
  if (!seeker) return { error: [404, 'Customer not found'] };
  if (!(await Booking.exists({ seekerId: seeker._id, providerId: me._id }))) return { error: [403, 'You can only report customers you have served'] };
  return { againstUserId: seeker.userId };
};

/** POST /api/reports (seeker | provider) */
exports.createReport = catchAsync(async (req, res) => {
  const { targetType, targetId, reason, details } = req.body;
  const resolved = await resolveTarget(req, targetType, targetId);
  if (resolved.error) return fail(res, resolved.error[0], resolved.error[1]);

  let report;
  try {
    report = await Report.create({
      reporterUserId: req.user.id,
      reporterRole: req.user.role,
      targetType,
      targetId,
      againstUserId: resolved.againstUserId,
      reason,
      details: details || undefined
    });
  } catch (err) {
    if (err.code === 11000) return fail(res, 409, 'You already have an open report for this item');
    throw err;
  }
  if (targetType === 'review') {
    // visible to moderators in the existing review queue too
    await Review.updateOne({ _id: targetId, isFlagged: { $ne: true } }, {
      $set: { isFlagged: true, flagReason: `Reported by provider: ${reason}`.slice(0, 500), flaggedBy: req.user.id, flaggedAt: new Date() }
    });
  }
  cache.del('admin:dashboard');
  notifyAdmins({
    title: 'New report',
    message: `A ${req.user.role} reported a ${targetType} (${reason})`,
    type: 'warning',
    actionUrl: '/admin/reports',
    metadata: { kind: 'report', reportId: report._id }
  });
  res.status(201).json({ success: true, message: 'Report submitted. Our team will review it.', data: report });
});

/** GET /api/reports/mine */
exports.myReports = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { reporterUserId: req.user.id };
  const [items, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Report.countDocuments(filter)
  ]);
  res.json({ success: true, data: items, pagination: buildPagination(total, page, limit) });
});

/* --------------------------------- admin --------------------------------- */

/** GET /api/admin/reports?status&targetType&search&from&to&page&limit */
exports.adminList = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};
  if (['open', 'resolved', 'dismissed'].includes(req.query.status)) filter.status = req.query.status;
  if (['review', 'booking', 'provider', 'seeker'].includes(req.query.targetType)) filter.targetType = req.query.targetType;
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).slice(0, 100)), 'i');
    filter.$or = [{ details: rx }, { reason: rx }];
  }
  applyDateRange(filter, req.query, 'createdAt');
  const [items, total, counts] = await Promise.all([
    Report.find(filter)
      .populate('reporterUserId', 'email role')
      .populate('againstUserId', 'email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Report.countDocuments(filter),
    Report.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
  ]);
  const byStatus = { open: 0, resolved: 0, dismissed: 0 };
  counts.forEach((c) => { byStatus[c._id] = c.count; });
  res.json({ success: true, data: items, pagination: buildPagination(total, page, limit), counts: byStatus });
});

/** PATCH /api/admin/reports/:id  { status?, adminNote?, hideReview? } - notifies the reporter of the outcome */
exports.adminUpdate = catchAsync(async (req, res) => {
  const report = await Report.findById(req.params.id);
  if (!report) return fail(res, 404, 'Report not found');
  const { status, adminNote, hideReview } = req.body;
  const wasOpen = report.status === 'open';
  if (adminNote !== undefined) report.adminNote = adminNote;
  if (status) {
    report.status = status;
    if (status !== 'open') { report.resolvedBy = req.user.id; report.resolvedAt = new Date(); }
  }
  if (hideReview && report.targetType === 'review') {
    const review = await Review.findByIdAndUpdate(report.targetId, {
      isHidden: true, hiddenReason: 'Removed after a report', hiddenBy: req.user.id, hiddenAt: new Date()
    });
    if (review) await recalcProviderRating(review.providerId);
  }
  await report.save();
  cache.del('admin:dashboard');
  if (wasOpen && report.status !== 'open') {
    await createNotification({
      userId: report.reporterUserId,
      title: report.status === 'resolved' ? 'Your report was resolved' : 'Your report was reviewed',
      message: report.adminNote || (report.status === 'resolved' ? 'Our team took action on your report.' : 'Our team reviewed your report and found no violation.'),
      category: 'system',
      type: report.status === 'resolved' ? 'success' : 'info',
      metadata: { reportId: report._id }
    });
  }
  res.json({ success: true, message: 'Report updated', data: report });
});
