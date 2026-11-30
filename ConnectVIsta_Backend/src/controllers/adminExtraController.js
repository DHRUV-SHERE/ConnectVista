/**
 * Admin: dashboard aggregate, bulk actions, per-document verification, review moderation,
 * service catalog CRUD and the admin notification feed.
 */
const mongoose = require('mongoose');
const User = require('../models/User');
const Token = require('../models/Token');
const ServiceProvider = require('../models/ServiceProvider');
const ServiceSeeker = require('../models/ServiceSeeker');
const Booking = require('../models/Booking');
const Subscription = require('../models/Subscription');
const ProviderVerification = require('../models/ProviderVerification');
const ProviderSupportRequest = require('../models/ProviderSupportRequest');
const ContactSubmission = require('../models/ContactSubmission');
const ProviderService = require('../models/ProviderService');
const Review = require('../models/Review');
const Report = require('../models/Report');
const Service = require('../models/Service');
const Notification = require('../models/Notification');
const PayoutRequest = require('../models/PayoutRequest');
const Payment = require('../models/Payment');
const catchAsync = require('../utils/catchAsync');
const cache = require('../utils/cache');
const socketManager = require('../utils/socketManager');
const { escapeRegex, parsePagination } = require('../utils/pagination');
const { applyDateRange, buildPagination } = require('../utils/dateRange');
const { createNotification } = require('../services/notificationService');
const { recalcProviderRating } = require('../services/ratingService');
const catalogService = require('../services/catalogService');
const { syncProviderAndNotify } = require('./admin_controller');
const { overallFromDocuments } = require('../utils/verificationStatus');

const PAID = ['paid', 'fully-paid', 'visiting-paid'];
const rx = (search) => ({ $regex: escapeRegex(search), $options: 'i' });
const getSearch = (query) => (typeof query.search === 'string' ? query.search.trim() : '');

/* ------------------------------------------------------------------------------------------ */
/* Dashboard                                                                                   */
/* ------------------------------------------------------------------------------------------ */

const DASHBOARD_TTL = 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

/** Last `n` calendar months (UTC), oldest first: [{ y, m, label }] */
const lastMonths = (n) => {
  const out = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push({ y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, label: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}` });
  }
  return out;
};

/**
 * GET /api/admin/stats/dashboard  (cached 60s)
 */
exports.getDashboard = catchAsync(async (req, res) => {
  const cached = cache.get('admin:dashboard');
  if (cached) {
    res.set('X-Cache', 'HIT');
    return res.json(cached);
  }

  const months = lastMonths(12);
  const since = new Date(Date.UTC(months[0].y, months[0].m - 1, 1));
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const ym = { y: { $year: '$createdAt' }, m: { $month: '$createdAt' } };

  const [
    userRoles,
    providerCounts,
    bookingStatus,
    bookingsToday,
    pendingVerifications,
    openSupport,
    pendingContacts,
    openReports,
    platformRevenueTotal,
    subscriptionRevenueTotal,
    bookingRevenueByMonth,
    subscriptionRevenueByMonth,
    userGrowth,
    planMix,
    queue,
    recentBookings,
    recentUsers,
    recentVerifications,
    recentSupport,
    recentContacts,
    pendingPayouts,
    refundRequired,
    pendingServiceRequests,
    activeSubscriptions
  ] = await Promise.all([
    User.aggregate([{ $group: { _id: { role: '$role', active: '$isActive' }, count: { $sum: 1 } } }]),
    ServiceProvider.aggregate([{ $group: { _id: '$verificationStatus', count: { $sum: 1 } } }]),
    Booking.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Booking.countDocuments({ createdAt: { $gte: startOfToday } }),
    ProviderVerification.countDocuments({ overallStatus: 'pending' }),
    ProviderSupportRequest.countDocuments({ status: { $in: ['open', 'in-progress'] } }),
    ContactSubmission.countDocuments({ status: 'pending' }),
    Report.countDocuments({ status: 'open' }),
    Booking.aggregate([
      { $match: { status: 'completed', paymentStatus: { $in: PAID } } },
      { $group: { _id: null, total: { $sum: '$platformFee' } } }
    ]),
    Subscription.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]),
    Booking.aggregate([
      { $match: { status: 'completed', paymentStatus: { $in: PAID }, createdAt: { $gte: since } } },
      { $group: { _id: ym, total: { $sum: '$platformFee' } } }
    ]),
    Subscription.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: ym, total: { $sum: '$amount' } } }
    ]),
    User.aggregate([
      { $match: { createdAt: { $gte: since }, role: { $in: ['seeker', 'provider'] } } },
      { $group: { _id: { ...ym, role: '$role' }, count: { $sum: 1 } } }
    ]),
    Subscription.aggregate([
      { $match: { status: 'active' } },
      { $group: { _id: '$plan', value: { $sum: 1 } } }
    ]),
    ProviderVerification.find({ overallStatus: 'pending' })
      .populate({ path: 'providerId', select: 'businessName name userId', populate: { path: 'userId', select: 'email phone' } })
      .sort({ createdAt: 1 })
      .limit(10)
      .lean(),
    Booking.find().select('status bookingDate createdAt totalPrice').sort({ createdAt: -1 }).limit(8).lean(),
    User.find({ role: { $in: ['seeker', 'provider'] } }).select('email role createdAt').sort({ createdAt: -1 }).limit(8).lean(),
    ProviderVerification.find().select('overallStatus createdAt providerId').populate('providerId', 'businessName').sort({ createdAt: -1 }).limit(8).lean(),
    ProviderSupportRequest.find().select('title priority status createdAt').sort({ createdAt: -1 }).limit(8).lean(),
    ContactSubmission.find().select('name subject status createdAt').sort({ createdAt: -1 }).limit(8).lean(),
    PayoutRequest.countDocuments({ status: { $in: ['pending', 'processing'] } }),
    Payment.countDocuments({ refundRequired: true, refundStatus: { $ne: 'refunded' } }),
    ProviderService.countDocuments({ 'customService.status': 'pending' }),
    Subscription.countDocuments({ status: 'active', endDate: { $gt: new Date() } })
  ]);

  const users = { total: 0, active: 0, inactive: 0, seekers: 0, providers: 0, admins: 0 };
  userRoles.forEach((r) => {
    users.total += r.count;
    if (r._id.active === false) users.inactive += r.count;
    else users.active += r.count;
    if (r._id.role === 'seeker') users.seekers += r.count;
    else if (r._id.role === 'provider') users.providers += r.count;
    else if (r._id.role === 'admin') users.admins += r.count;
  });

  const providers = { total: 0, verified: 0, pending: 0, rejected: 0 };
  providerCounts.forEach((p) => {
    providers.total += p.count;
    if (p._id === 'approved') providers.verified += p.count;
    else if (p._id === 'rejected') providers.rejected += p.count;
    else providers.pending += p.count;
  });

  const bookingsByStatus = {};
  let totalBookings = 0;
  bookingStatus.forEach((b) => {
    bookingsByStatus[b._id] = b.count;
    totalBookings += b.count;
  });

  const monthKey = (id) => `${id.y}-${pad(id.m)}`;
  const bookingRev = new Map(bookingRevenueByMonth.map((r) => [monthKey(r._id), r.total]));
  const subRev = new Map(subscriptionRevenueByMonth.map((r) => [monthKey(r._id), r.total]));
  const revenueByMonth = months.map((mo) => ({
    label: mo.label,
    year: mo.y,
    month: mo.m,
    bookings: bookingRev.get(mo.label) || 0,
    subscriptions: subRev.get(mo.label) || 0,
    total: (bookingRev.get(mo.label) || 0) + (subRev.get(mo.label) || 0)
  }));

  const growth = new Map(months.map((mo) => [mo.label, { label: mo.label, year: mo.y, month: mo.m, seekers: 0, providers: 0, total: 0 }]));
  userGrowth.forEach((g) => {
    const row = growth.get(monthKey(g._id));
    if (!row) return;
    if (g._id.role === 'seeker') row.seekers += g.count;
    else row.providers += g.count;
    row.total += g.count;
  });

  const activity = [
    ...recentBookings.map((b) => ({ type: 'booking', id: b._id, title: `New booking (${b.status})`, detail: b.totalPrice != null ? `Rs ${b.totalPrice}` : '', at: b.createdAt })),
    ...recentUsers.map((u) => ({ type: 'signup', id: u._id, title: `New ${u.role} signed up`, detail: u.email, at: u.createdAt })),
    ...recentVerifications.map((v) => ({
      type: 'verification',
      id: v._id,
      title: `Verification ${v.overallStatus}`,
      detail: v.providerId?.businessName || '',
      at: v.createdAt
    })),
    ...recentSupport.map((s) => ({ type: 'support', id: s._id, title: `Support ticket (${s.priority})`, detail: s.title, at: s.createdAt })),
    ...recentContacts.map((c) => ({ type: 'contact', id: c._id, title: 'Contact message', detail: `${c.name}: ${c.subject}`, at: c.createdAt }))
  ]
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 15);

  const payload = {
    success: true,
    data: {
      counts: {
        users,
        providers,
        seekers: users.seekers,
        bookings: { total: totalBookings, today: bookingsToday, completed: bookingsByStatus.completed || 0 },
        pendingVerifications,
        openSupportTickets: openSupport,
        pendingContacts,
        openReports,
        pendingPayouts,
        refundRequired,
        pendingServiceRequests,
        activeSubscriptions
      },
      revenue: {
        platformFees: platformRevenueTotal[0]?.total || 0,
        subscriptions: subscriptionRevenueTotal[0]?.total || 0,
        total: (platformRevenueTotal[0]?.total || 0) + (subscriptionRevenueTotal[0]?.total || 0)
      },
      revenueByMonth,
      bookingsByStatus,
      userGrowthByMonth: Array.from(growth.values()),
      planMix: planMix.map((p) => ({ name: p._id, value: p.value })),
      recentActivity: activity,
      pendingVerificationQueue: queue.map((v) => ({
        id: v._id,
        provider: v.providerId
          ? {
              id: v.providerId._id,
              businessName: v.providerId.businessName,
              name: v.providerId.name,
              email: v.providerId.userId?.email,
              phone: v.providerId.userId?.phone
            }
          : null,
        documents: (v.documents || []).length,
        submittedAt: v.createdAt
      })),
      generatedAt: new Date().toISOString()
    }
  };

  cache.set('admin:dashboard', payload, DASHBOARD_TTL);
  res.set('X-Cache', 'MISS');
  res.json(payload);
});

/* ------------------------------------------------------------------------------------------ */
/* Bulk actions                                                                                */
/* ------------------------------------------------------------------------------------------ */

/**
 * POST /api/admin/users/bulk-status  { ids[], isActive, reason? }
 * Admin accounts (including the caller) are skipped. Suspending revokes sessions and drops sockets.
 */
exports.bulkUserStatus = catchAsync(async (req, res) => {
  const { ids, isActive } = req.body;
  const targets = await User.find({ _id: { $in: ids }, role: { $ne: 'admin' } }).select('_id').lean();
  const targetIds = targets.map((u) => u._id);
  const found = new Set(targetIds.map(String));
  const skipped = ids.filter((id) => !found.has(String(id).toLowerCase()));

  let modified = 0;
  if (targetIds.length) {
    const result = await User.updateMany({ _id: { $in: targetIds } }, { $set: { isActive } });
    modified = result.modifiedCount || 0;

    if (isActive === false) {
      await Token.deleteMany({ userId: { $in: targetIds } });
      await User.updateMany({ _id: { $in: targetIds } }, { $inc: { tokenVersion: 1 } });
      targetIds.forEach((id) => socketManager.disconnectUser(String(id)));
    } else {
      await Promise.all(
        targetIds.map((id) =>
          createNotification({
            userId: id,
            title: 'Account Reactivated',
            message: 'Your account has been reactivated by an administrator.',
            category: 'system',
            type: 'success'
          })
        )
      );
    }
  }

  cache.del('admin:dashboard');
  res.json({
    success: true,
    message: `${modified} user(s) ${isActive ? 'reactivated' : 'suspended'}`,
    data: { requested: ids.length, matched: targetIds.length, modified, skipped }
  });
});

/**
 * POST /api/admin/verifications/bulk  { ids[], status: approved|rejected, reason? (required when rejected) }
 * Updates overall + every pending document, syncs the provider, and notifies each provider.
 */
exports.bulkVerification = catchAsync(async (req, res) => {
  const { ids, status, reason } = req.body;
  const verifications = await ProviderVerification.find({ _id: { $in: ids } });
  const found = new Set(verifications.map((v) => String(v._id)));
  const notFound = ids.filter((id) => !found.has(String(id).toLowerCase()));

  const now = new Date();
  let updated = 0;
  for (const v of verifications) {
    v.overallStatus = status;
    v.rejectionReason = status === 'rejected' ? reason : undefined;
    v.reviewedBy = req.user.id;
    v.reviewedAt = now;
    v.updatedAt = now;
    v.documents.forEach((d) => {
      if (d.status === 'pending') {
        d.status = status;
        d.reviewedAt = now;
        if (status === 'rejected') d.rejectionReason = reason;
      }
    });
    await v.save();
    await syncProviderAndNotify(v, status, reason);
    updated += 1;
  }

  cache.del('admin:dashboard');
  res.json({
    success: true,
    message: `${updated} verification(s) ${status}`,
    data: { requested: ids.length, updated, notFound }
  });
});

/**
 * PATCH /api/admin/verifications/:id/documents/:docId  { status: approved|rejected, reason? }
 * Stores the per-document decision, then recomputes the overall status:
 *   any rejected -> rejected; all approved -> approved; otherwise pending.
 */
exports.updateVerificationDocument = catchAsync(async (req, res) => {
  const { status, reason } = req.body;
  const verification = await ProviderVerification.findById(req.params.id);
  if (!verification) return res.status(404).json({ success: false, message: 'Verification not found' });

  const doc = verification.documents.id(req.params.docId);
  if (!doc) return res.status(404).json({ success: false, message: 'Document not found' });

  doc.status = status;
  doc.reviewedAt = new Date();
  doc.rejectionReason = status === 'rejected' ? reason : undefined;

  // Only the latest upload of each document type counts
  const overall = overallFromDocuments(verification.documents);

  const changed = overall !== verification.overallStatus;
  verification.overallStatus = overall;
  verification.reviewedBy = req.user.id;
  verification.reviewedAt = new Date();
  verification.rejectionReason = overall === 'rejected' ? reason || verification.rejectionReason : undefined;
  verification.updatedAt = new Date();
  await verification.save();

  if (changed) {
    await syncProviderAndNotify(verification, overall, reason);
  } else if (status === 'rejected') {
    // overall stays rejected but the provider should still learn about this document
    const provider = await ServiceProvider.findById(verification.providerId).select('userId');
    if (provider) {
      await createNotification({
        userId: provider.userId,
        title: 'Document Rejected',
        message: `Your ${doc.documentType.replace(/-/g, ' ')} was rejected${reason ? ': ' + reason : ''}.`,
        category: 'verification',
        type: 'error',
        actionUrl: '/service-provider/verification'
      });
    }
  }

  cache.del('admin:dashboard');
  res.json({ success: true, data: { verification, overallStatus: overall } });
});

/* ------------------------------------------------------------------------------------------ */
/* Review moderation                                                                           */
/* ------------------------------------------------------------------------------------------ */

/**
 * GET /api/admin/reviews?rating&flagged=true|false&hidden=true|false&providerId&search&from&to&page&limit
 */
exports.getReviews = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};

  const rating = parseInt(req.query.rating, 10);
  if (rating >= 1 && rating <= 5) filter.rating = rating;
  if (req.query.flagged === 'true') filter.isFlagged = true;
  else if (req.query.flagged === 'false') filter.isFlagged = { $ne: true };
  if (req.query.hidden === 'true') filter.isHidden = true;
  else if (req.query.hidden === 'false') filter.isHidden = { $ne: true };
  if (/^[a-f\d]{24}$/i.test(req.query.providerId || '')) filter.providerId = req.query.providerId;
  applyDateRange(filter, req.query, 'createdAt');

  const search = getSearch(req.query);
  if (search) {
    const [seekers, providers] = await Promise.all([
      ServiceSeeker.find({ name: rx(search) }).select('_id').limit(300).lean(),
      ServiceProvider.find({ $or: [{ businessName: rx(search) }, { name: rx(search) }] }).select('_id').limit(300).lean()
    ]);
    filter.$or = [
      { reviewText: rx(search) },
      ...(seekers.length ? [{ seekerId: { $in: seekers.map((s) => s._id) } }] : []),
      ...(providers.length ? [{ providerId: { $in: providers.map((p) => p._id) } }] : [])
    ];
  }

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate('seekerId', 'name profileImage')
      .populate('providerId', 'businessName name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter)
  ]);

  res.json({ success: true, data: reviews, pagination: buildPagination(total, page, limit) });
});

const setFlag = (flagged) =>
  catchAsync(async (req, res) => {
    const update = flagged
      ? { isFlagged: true, flagReason: req.body.reason || undefined, flaggedBy: req.user.id, flaggedAt: new Date() }
      : { isFlagged: false, $unset: { flagReason: '', flaggedBy: '', flaggedAt: '' } };
    const review = await Review.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
    res.json({ success: true, message: flagged ? 'Review flagged' : 'Review unflagged', data: review });
  });

exports.flagReview = setFlag(true);
exports.unflagReview = setFlag(false);

const setHidden = (hidden) =>
  catchAsync(async (req, res) => {
    const update = hidden
      ? { isHidden: true, hiddenReason: req.body?.reason || undefined, hiddenBy: req.user.id, hiddenAt: new Date() }
      : { isHidden: false, $unset: { hiddenReason: '', hiddenBy: '', hiddenAt: '' } };
    const review = await Review.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!review) return res.status(404).json({ success: false, message: 'Review not found' });
    const rating = await recalcProviderRating(review.providerId);
    // the author and the reviewed provider both see the moderation outcome
    try {
      const [seeker, provider] = await Promise.all([
        ServiceSeeker.findById(review.seekerId).select('userId').lean(),
        ServiceProvider.findById(review.providerId).select('userId').lean()
      ]);
      const reason = req.body?.reason ? `: ${String(req.body.reason).slice(0, 150)}` : '';
      if (seeker?.userId) {
        await createNotification({
          userId: seeker.userId,
          title: hidden ? 'Your review was removed' : 'Your review was restored',
          message: hidden ? `A moderator removed your review${reason}.` : 'A moderator restored your review.',
          category: 'review',
          type: hidden ? 'warning' : 'success',
          actionUrl: '/user/bookings'
        });
      }
      if (provider?.userId) {
        await createNotification({
          userId: provider.userId,
          title: hidden ? 'A review was removed' : 'A review was restored',
          message: 'Your rating has been recalculated.',
          category: 'review',
          type: 'info',
          actionUrl: '/service-provider/reviews'
        });
      }
    } catch (_) { /* notifications are best effort */ }
    res.json({
      success: true,
      message: hidden ? 'Review hidden' : 'Review restored',
      data: review,
      providerRating: rating
    });
  });

exports.hideReview = setHidden(true);
exports.unhideReview = setHidden(false);
// DELETE is a soft delete: the review stays in the database but is hidden everywhere
exports.deleteReview = setHidden(true);

/* ------------------------------------------------------------------------------------------ */
/* Service catalog CRUD                                                                        */
/* ------------------------------------------------------------------------------------------ */

const providersUsing = (name) =>
  ProviderService.countDocuments({ $or: [{ 'mainService.name': name }, { 'subServices.name': name }] });

/**
 * GET /api/admin/services?search&category&isActive&page&limit
 */
exports.listServices = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};
  if (req.query.isActive === 'true') filter.isActive = true;
  else if (req.query.isActive === 'false') filter.isActive = false;
  if (req.query.category) filter.category = String(req.query.category).slice(0, 100);
  const search = getSearch(req.query);
  if (search) filter.$or = [{ name: rx(search) }, { description: rx(search) }];
  applyDateRange(filter, req.query, 'createdAt');

  const [items, total] = await Promise.all([
    Service.find(filter).sort({ category: 1, name: 1 }).skip(skip).limit(limit).lean(),
    Service.countDocuments(filter)
  ]);
  res.json({ success: true, data: items, pagination: buildPagination(total, page, limit) });
});

exports.createService = catchAsync(async (req, res) => {
  const service = await Service.create(req.body); // duplicate names -> 409 via errorHandler
  await catalogService.refreshCatalog();
  res.status(201).json({ success: true, message: 'Service created', data: service });
});

exports.updateService = catchAsync(async (req, res) => {
  const service = await Service.findById(req.params.id);
  if (!service) return res.status(404).json({ success: false, message: 'Service not found' });
  Object.assign(service, req.body, { updatedAt: new Date() });
  await service.save();
  await catalogService.refreshCatalog();
  res.json({ success: true, message: 'Service updated', data: service });
});

/**
 * DELETE /api/admin/services/:id
 * Soft-deletes (isActive=false) when providers still offer the service, otherwise removes it.
 */
exports.deleteService = catchAsync(async (req, res) => {
  const service = await Service.findById(req.params.id);
  if (!service) return res.status(404).json({ success: false, message: 'Service not found' });

  const using = await providersUsing(service.name);
  if (using > 0) {
    service.isActive = false;
    service.updatedAt = new Date();
    await service.save();
    await catalogService.refreshCatalog();
    return res.json({
      success: true,
      message: `Service deactivated (${using} provider(s) still offer it)`,
      data: { softDeleted: true, providersUsing: using, service }
    });
  }

  await service.deleteOne();
  await catalogService.refreshCatalog();
  res.json({ success: true, message: 'Service deleted', data: { softDeleted: false, providersUsing: 0 } });
});

/* ------------------------------------------------------------------------------------------ */
/* Admin notifications                                                                         */
/* ------------------------------------------------------------------------------------------ */

/**
 * GET /api/admin/notifications?isRead&from&to&page&limit
 * Persisted admin events (new verification submitted, support ticket, contact message ...)
 * for the calling admin plus live counts of the pending work queues.
 * Mark-as-read uses the generic /api/notifications endpoints.
 */
exports.getAdminNotifications = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = { userId: req.user.id, category: 'admin' };
  if (req.query.isRead === 'true') filter.isRead = true;
  else if (req.query.isRead === 'false') filter.isRead = false;
  applyDateRange(filter, req.query, 'createdAt');

  const [notifications, total, unreadCount, verifications, supportTickets, contacts, reports, payouts, refunds, serviceRequests] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId: req.user.id, category: 'admin', isRead: false }),
    ProviderVerification.countDocuments({ overallStatus: 'pending' }),
    ProviderSupportRequest.countDocuments({ status: { $in: ['open', 'in-progress'] } }),
    ContactSubmission.countDocuments({ status: 'pending' }),
    Report.countDocuments({ status: 'open' }),
    PayoutRequest.countDocuments({ status: { $in: ['pending', 'processing'] } }),
    Payment.countDocuments({ refundRequired: true, refundStatus: { $ne: 'refunded' } }),
    ProviderService.countDocuments({ 'customService.status': 'pending' })
  ]);

  res.json({
    success: true,
    data: notifications,
    pagination: buildPagination(total, page, limit),
    unreadCount,
    pending: {
      verifications,
      supportTickets,
      contacts,
      reports,
      payouts,
      refunds,
      serviceRequests,
      total: verifications + supportTickets + contacts + reports + payouts + refunds + serviceRequests
    }
  });
});


/* ------------------------------------------------------------------------------------------ */
/* Provider custom-service requests ("Other (not listed)")                                      */
/* ------------------------------------------------------------------------------------------ */

/**
 * GET /api/admin/service-requests?status=pending|approved|rejected&search&page&limit
 * Services a provider typed in because theirs is not in the catalog.
 */
exports.listServiceRequests = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = { 'mainService.name': 'other' };
  if (['pending', 'approved', 'rejected'].includes(req.query.status)) filter['customService.status'] = req.query.status;
  const search = getSearch(req.query);
  if (search) filter['customService.name'] = rx(search);
  applyDateRange(filter, req.query, 'createdAt');

  const [items, total, counts] = await Promise.all([
    ProviderService.find(filter)
      .populate({ path: 'providerId', select: 'businessName name userId', populate: { path: 'userId', select: 'email phone' } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ProviderService.countDocuments(filter),
    ProviderService.aggregate([{ $match: { 'mainService.name': 'other' } }, { $group: { _id: '$customService.status', count: { $sum: 1 } } }])
  ]);
  const byStatus = { pending: 0, approved: 0, rejected: 0 };
  counts.forEach((c) => { if (c._id) byStatus[c._id] = c.count; });
  res.json({ success: true, data: items, pagination: buildPagination(total, page, limit), counts: byStatus });
});

/**
 * PATCH /api/admin/service-requests/:id  { status:'approved'|'rejected', note? }
 * Approving adds the name to the catalog (category "other") so every provider/seeker can use it; the provider is notified either way.
 */
exports.reviewServiceRequest = catchAsync(async (req, res) => {
  const ps = await ProviderService.findOne({ _id: req.params.id, 'mainService.name': 'other' });
  if (!ps) return res.status(404).json({ success: false, message: 'Request not found' });
  const { status, note } = req.body;
  const name = ps.customService?.name;

  if (status === 'approved' && name) {
    const exists = await Service.findOne({ name: new RegExp(`^${escapeRegex(name)}$`, 'i') }).select('_id').lean();
    if (!exists) {
      await Service.create({ name, category: 'other', description: `Provider-suggested service: ${name}`, isActive: true });
      await catalogService.refreshCatalog();
    }
  }
  ps.customService.status = status;
  ps.customService.reviewNote = note || undefined;
  ps.customService.reviewedAt = new Date();
  await ps.save();
  cache.del('admin:dashboard');

  const provider = await ServiceProvider.findById(ps.providerId).select('userId').lean();
  if (provider?.userId) {
    await createNotification({
      userId: provider.userId,
      title: status === 'approved' ? 'Custom service approved' : 'Custom service not approved',
      message: `"${name || 'Your service'}" was ${status}${note ? `: ${String(note).slice(0, 200)}` : '.'}`,
      category: 'system',
      type: status === 'approved' ? 'success' : 'warning',
      actionUrl: '/service-provider/services'
    });
  }
  res.json({ success: true, message: `Request ${status}`, data: ps });
});

/* ------------------------------------------------------------------------------------------ */
/* Broadcast                                                                                    */
/* ------------------------------------------------------------------------------------------ */

/**
 * POST /api/admin/broadcast  { audience:'all'|'seekers'|'providers', title, message, actionUrl? }
 * Sends an in-app announcement to every active user of the audience (category "system", always delivered).
 */
exports.broadcast = catchAsync(async (req, res) => {
  const { audience, title, message, actionUrl } = req.body;
  const roles = audience === 'seekers' ? ['seeker'] : audience === 'providers' ? ['provider'] : ['seeker', 'provider'];
  const cursor = User.find({ role: { $in: roles }, isActive: { $ne: false } }).select('_id').lean().cursor();

  let sent = 0;
  let batch = [];
  const flush = async () => {
    if (!batch.length) return;
    const docs = await Notification.insertMany(
      batch.map((id) => ({ userId: id, title, message, category: 'system', type: 'info', ...(actionUrl ? { actionUrl } : {}), metadata: { kind: 'broadcast' } }))
    );
    docs.forEach((d) => socketManager.emitToUser(String(d.userId), 'notification:new', d));
    sent += docs.length;
    batch = [];
  };
  for await (const u of cursor) {
    batch.push(u._id);
    if (batch.length >= 500) await flush();
  }
  await flush();
  res.json({ success: true, message: `Announcement sent to ${sent} user(s)`, data: { sent, audience } });
});
