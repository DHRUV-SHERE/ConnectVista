const logger = require('../utils/logger');
const { escapeRegex, parsePagination } = require('../utils/pagination');
const { applyDateRange, parseDateRange, buildPagination } = require('../utils/dateRange');
const User = require('../models/User');
const ServiceProvider = require('../models/ServiceProvider');
const ServiceSeeker = require('../models/ServiceSeeker');
const Booking = require('../models/Booking');
const Subscription = require('../models/Subscription');
const ProviderVerification = require('../models/ProviderVerification');
const ProviderService = require('../models/ProviderService');
const { revokeUserSessions } = require('./../services/sessionService');
const { createNotification } = require('../services/notificationService');

const PAID = ['paid', 'fully-paid', 'visiting-paid'];
// Secrets / internal counters that must never reach the admin UI
const USER_HIDDEN = '-password -resetPasswordToken -resetPasswordExpires -tokenVersion -__v';
const rx = (search) => ({ $regex: escapeRegex(search), $options: 'i' });
const getSearch = (query) => (typeof query.search === 'string' ? query.search.trim() : '');
const serverError = (res) => res.status(500).json({ success: false, message: 'Server error' });

/** User ids whose email or phone matches `search`. */
const userIdsByContact = async (search) => {
  const users = await User.find({ $or: [{ email: rx(search) }, { phone: rx(search) }] })
    .select('_id')
    .limit(500)
    .lean();
  return users.map((u) => u._id);
};

const getDashboardStats = async (req, res) => {
  try {
    const [
      totalUsers,
      totalProviders,
      totalSeekers,
      totalBookings,
      completedBookings,
      pendingVerifications
    ] = await Promise.all([
      User.countDocuments({ role: { $in: ['seeker', 'provider'] } }),
      ServiceProvider.countDocuments(),
      ServiceSeeker.countDocuments(),
      Booking.countDocuments(),
      Booking.countDocuments({ status: 'completed' }),
      ProviderVerification.countDocuments({ overallStatus: 'pending' })
    ]);

    const revenue = await Booking.aggregate([
      { $match: { status: 'completed', paymentStatus: { $in: PAID } } },
      { $group: { _id: null, total: { $sum: '$platformFee' } } }
    ]);

    res.json({
      success: true,
      data: {
        totalUsers,
        totalProviders,
        totalSeekers,
        totalBookings,
        completedBookings,
        pendingVerifications,
        totalRevenue: revenue[0]?.total || 0
      }
    });
  } catch (error) {
    logger.error('Dashboard stats error:', { error: error.message });
    serverError(res);
  }
};

/**
 * GET /api/admin/users?role&status=active|inactive&search&from&to&page&limit
 * search matches email, phone and the profile (provider/seeker) name.
 */
const getAllUsers = async (req, res) => {
  try {
    const { role, status } = req.query;
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    const query = {};
    if (role) query.role = role;
    if (status) query.isActive = status === 'active';
    applyDateRange(query, req.query, 'createdAt');

    const search = getSearch(req.query);
    if (search) {
      const [providers, seekers] = await Promise.all([
        ServiceProvider.find({ $or: [{ businessName: rx(search) }, { name: rx(search) }] }).select('userId').limit(500).lean(),
        ServiceSeeker.find({ name: rx(search) }).select('userId').limit(500).lean()
      ]);
      query.$or = [
        { email: rx(search) },
        { phone: rx(search) },
        { _id: { $in: [...providers, ...seekers].map((p) => p.userId).filter(Boolean) } }
      ];
    }

    const [users, total] = await Promise.all([
      User.find(query).select(USER_HIDDEN).sort({ createdAt: -1 }).skip(skip).limit(limit),
      User.countDocuments(query)
    ]);

    const userIds = users.map((u) => u._id);
    const [providers, seekers] = await Promise.all([
      ServiceProvider.find({ userId: { $in: userIds } }).populate('userId', 'email phone'),
      ServiceSeeker.find({ userId: { $in: userIds } }).populate('userId', 'email phone')
    ]);
    const idOf = (p) => String(p.userId?._id || p.userId);
    const providerByUser = new Map(providers.map((p) => [idOf(p), p]));
    const seekerByUser = new Map(seekers.map((s) => [idOf(s), s]));

    const enrichedUsers = users.map((user) => {
      const provider = providerByUser.get(String(user._id));
      const seeker = seekerByUser.get(String(user._id));
      return {
        ...user.toObject(),
        profile: provider ? provider.toObject() : seeker ? seeker.toObject() : null
      };
    });

    res.json({ success: true, data: enrichedUsers, pagination: buildPagination(total, page, limit) });
  } catch (error) {
    logger.error('Get users error:', { error: error.message });
    serverError(res);
  }
};

/**
 * GET /api/admin/providers?status=<verificationStatus>&search&from&to&page&limit
 */
const getAllProviders = async (req, res) => {
  try {
    const { status } = req.query;
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    const query = {};
    if (status) query.verificationStatus = status;
    applyDateRange(query, req.query, 'createdAt');

    const search = getSearch(req.query);
    if (search) {
      const userIds = await userIdsByContact(search);
      query.$or = [{ businessName: rx(search) }, { name: rx(search) }, { userId: { $in: userIds } }];
    }

    const [providers, total] = await Promise.all([
      ServiceProvider.find(query)
        .populate('userId', 'email phone isActive createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ServiceProvider.countDocuments(query)
    ]);

    const providerServices = await ProviderService.find({ providerId: { $in: providers.map((p) => p._id) } });
    const serviceByProvider = new Map(providerServices.map((s) => [String(s.providerId), s]));

    const formattedProviders = providers.map((p) => {
      const provider = p.toObject();
      provider.service = serviceByProvider.get(String(p._id))?.mainService?.name || 'N/A';
      return provider;
    });

    res.json({ success: true, data: formattedProviders, pagination: buildPagination(total, page, limit) });
  } catch (error) {
    logger.error('Get providers error:', { error: error.message });
    serverError(res);
  }
};

/**
 * GET /api/admin/seekers?status=active|inactive&search&from&to&page&limit
 */
const getAllSeekers = async (req, res) => {
  try {
    const { status } = req.query;
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    const seekerQuery = {};
    applyDateRange(seekerQuery, req.query, 'createdAt');

    // status lives on User; search can hit name (seeker) or email/phone (user)
    const search = getSearch(req.query);
    let userFilter = null;
    if (status) userFilter = { isActive: status === 'active' };
    if (userFilter) {
      const ids = await User.find({ role: 'seeker', ...userFilter }).select('_id').lean();
      seekerQuery.userId = { $in: ids.map((u) => u._id) };
    }
    if (search) {
      const contactIds = await userIdsByContact(search);
      const or = [{ name: rx(search) }, { userId: { $in: contactIds } }];
      // keep the status constraint when both are present
      if (seekerQuery.userId) {
        seekerQuery.$and = [{ userId: seekerQuery.userId }, { $or: or }];
        delete seekerQuery.userId;
      } else {
        seekerQuery.$or = or;
      }
    }

    const [seekers, total] = await Promise.all([
      ServiceSeeker.find(seekerQuery)
        .populate('userId', 'email phone isActive createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ServiceSeeker.countDocuments(seekerQuery)
    ]);

    const bookingCounts = await Booking.aggregate([
      { $match: { seekerId: { $in: seekers.map((s) => s._id) } } },
      { $group: { _id: '$seekerId', count: { $sum: 1 } } }
    ]);
    const countBySeeker = new Map(bookingCounts.map((b) => [String(b._id), b.count]));

    const seekersWithBookings = seekers.map((seeker) => ({
      ...seeker.toObject(),
      totalBookings: countBySeeker.get(String(seeker._id)) || 0
    }));

    res.json({ success: true, data: seekersWithBookings, pagination: buildPagination(total, page, limit) });
  } catch (error) {
    logger.error('Get seekers error:', { error: error.message });
    serverError(res);
  }
};

/**
 * PATCH /api/admin/users/:id/status  { isActive }
 * Suspending also revokes every refresh token / outstanding access token and drops live sockets.
 */
const updateUserStatus = async (req, res) => {
  try {
    const { isActive } = req.body;
    if (req.params.id === req.user.id) {
      return res.status(400).json({ success: false, message: 'You cannot change your own account status' });
    }
    const user = await User.findByIdAndUpdate(req.params.id, { isActive }, { new: true }).select(USER_HIDDEN);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (isActive === false) {
      await revokeUserSessions(user._id);
    } else {
      await createNotification({
        userId: user._id,
        title: 'Account reactivated',
        message: 'Your account was reactivated by an administrator.',
        category: 'system',
        type: 'success'
      });
    }

    res.json({ success: true, data: user });
  } catch (error) {
    logger.error('Update user status error:', { error: error.message });
    serverError(res);
  }
};

/**
 * GET /api/admin/bookings?status&paymentStatus&search&from&to&dateField=createdAt|bookingDate&page&limit
 * search: booking id, seeker name, provider business name, service name
 */
const getAllBookings = async (req, res) => {
  try {
    const { status, paymentStatus } = req.query;
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    const query = {};
    if (status) query.status = status;
    if (paymentStatus) query.paymentStatus = paymentStatus;
    applyDateRange(query, req.query, req.query.dateField === 'bookingDate' ? 'bookingDate' : 'createdAt');

    const search = getSearch(req.query);
    if (search) {
      const [seekers, providers] = await Promise.all([
        ServiceSeeker.find({ name: rx(search) }).select('_id').limit(300).lean(),
        ServiceProvider.find({ $or: [{ businessName: rx(search) }, { name: rx(search) }] }).select('_id').limit(300).lean()
      ]);
      const or = [];
      if (/^[a-f\d]{24}$/i.test(search)) or.push({ _id: search });
      if (seekers.length) or.push({ seekerId: { $in: seekers.map((s) => s._id) } });
      if (providers.length) or.push({ providerId: { $in: providers.map((p) => p._id) } });
      query.$or = or.length ? or : [{ _id: null }];
    }

    const [bookings, total] = await Promise.all([
      Booking.find(query)
        .populate('seekerId', 'name email phone')
        .populate('providerId', 'businessName')
        .populate('serviceId', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Booking.countDocuments(query)
    ]);

    res.json({ success: true, data: bookings, pagination: buildPagination(total, page, limit) });
  } catch (error) {
    logger.error('Get bookings error:', { error: error.message });
    serverError(res);
  }
};

const monthLabel = (y, m) => `${y}-${String(m).padStart(2, '0')}`;

/**
 * GET /api/admin/revenue?period=7days|30days|6months|12months&from&to
 * Respects the period (or explicit from/to). monthlyRevenue is chronological across year boundaries;
 * each row keeps `_id` (month number) for older clients and adds `year` and `label` (YYYY-MM).
 * dailyRevenue is added for ranges up to ~31 days.
 */
const getRevenueData = async (req, res) => {
  try {
    const { period = '6months' } = req.query;

    const now = new Date();
    let dateFilter = new Date(now);
    if (period === '7days') dateFilter.setDate(dateFilter.getDate() - 7);
    else if (period === '30days') dateFilter.setDate(dateFilter.getDate() - 30);
    else if (period === '6months') dateFilter.setMonth(dateFilter.getMonth() - 6);
    else dateFilter.setFullYear(dateFilter.getFullYear() - 1);

    // explicit range overrides the preset
    const custom = parseDateRange(req.query);
    const rangeFrom = (custom && custom.$gte) || dateFilter;
    const rangeTo = (custom && custom.$lte) || now;
    const createdAt = { $gte: rangeFrom, $lte: rangeTo };

    const bookingMatch = { status: 'completed', paymentStatus: { $in: PAID }, createdAt };
    const subMatch = { createdAt };

    const spanDays = (rangeTo - rangeFrom) / (24 * 60 * 60 * 1000);
    const wantDaily = spanDays <= 31;

    const [
      bookingRevenue,
      subscriptionRevenue,
      monthlyBookings,
      monthlySubscriptions,
      dailyBookings,
      dailySubscriptions
    ] = await Promise.all([
      Booking.aggregate([{ $match: bookingMatch }, { $group: { _id: null, total: { $sum: '$platformFee' }, count: { $sum: 1 } } }]),
      Subscription.aggregate([{ $match: subMatch }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
      Booking.aggregate([
        { $match: bookingMatch },
        {
          $group: {
            _id: { y: { $year: '$createdAt' }, m: { $month: '$createdAt' } },
            total: { $sum: '$platformFee' },
            count: { $sum: 1 }
          }
        }
      ]),
      Subscription.aggregate([
        { $match: subMatch },
        {
          $group: {
            _id: { y: { $year: '$createdAt' }, m: { $month: '$createdAt' } },
            total: { $sum: '$amount' },
            count: { $sum: 1 }
          }
        }
      ]),
      wantDaily
        ? Booking.aggregate([
            { $match: bookingMatch },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, total: { $sum: '$platformFee' }, count: { $sum: 1 } } }
          ])
        : [],
      wantDaily
        ? Subscription.aggregate([
            { $match: subMatch },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, total: { $sum: '$amount' }, count: { $sum: 1 } } }
          ])
        : []
    ]);

    // Chronological month list from the start of the range to its end (crosses year boundaries correctly)
    const monthKeys = [];
    const cursor = new Date(Date.UTC(rangeFrom.getUTCFullYear(), rangeFrom.getUTCMonth(), 1));
    const last = new Date(Date.UTC(rangeTo.getUTCFullYear(), rangeTo.getUTCMonth(), 1));
    while (cursor <= last && monthKeys.length < 60) {
      monthKeys.push({ y: cursor.getUTCFullYear(), m: cursor.getUTCMonth() + 1 });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    const find = (rows, k) => rows.find((r) => r._id.y === k.y && r._id.m === k.m) || { total: 0, count: 0 };
    const combinedMonthly = monthKeys.map((k) => {
      const b = find(monthlyBookings, k);
      const s = find(monthlySubscriptions, k);
      return {
        _id: k.m,
        year: k.y,
        label: monthLabel(k.y, k.m),
        total: b.total + s.total,
        bookings: b.total,
        subscriptions: s.total,
        bookingsCount: b.count,
        subsCount: s.count
      };
    });

    let dailyRevenue;
    if (wantDaily) {
      const map = new Map();
      dailyBookings.forEach((d) => map.set(d._id, { date: d._id, total: d.total, bookings: d.total, subscriptions: 0 }));
      dailySubscriptions.forEach((d) => {
        const row = map.get(d._id) || { date: d._id, total: 0, bookings: 0, subscriptions: 0 };
        row.subscriptions += d.total;
        row.total += d.total;
        map.set(d._id, row);
      });
      dailyRevenue = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    }

    const topProviders = await ServiceProvider.find().populate('userId', 'email').sort({ totalEarnings: -1 }).limit(5);

    const recentBookings = await Booking.find({ paymentStatus: { $in: PAID }, createdAt })
      .populate('providerId', 'businessName email phone city')
      .sort({ createdAt: -1 })
      .limit(5);
    const recentSubs = await Subscription.find(subMatch)
      .populate('providerId', 'businessName email phone city')
      .sort({ createdAt: -1 })
      .limit(10);

    const transactions = [
      ...recentBookings.map((b) => ({
        _id: b._id,
        type: 'booking',
        amount: b.platformFee,
        status: b.status,
        providerId: b.providerId,
        paymentDetails: { transactionId: `BK-${b._id.toString().slice(-6)}`, method: 'online' },
        createdAt: b.createdAt
      })),
      ...recentSubs.map((s) => ({
        _id: s._id,
        type: 'subscription',
        amount: s.amount,
        status: s.status,
        plan: s.plan,
        duration: s.duration,
        providerId: s.providerId,
        paymentDetails: s.paymentDetails,
        startDate: s.startDate,
        endDate: s.endDate,
        createdAt: s.createdAt
      }))
    ]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 15);

    const planDist = await Subscription.aggregate([{ $group: { _id: '$plan', value: { $sum: 1 } } }]);

    res.json({
      success: true,
      data: {
        period,
        range: { from: rangeFrom, to: rangeTo },
        totalRevenue: bookingRevenue[0]?.total || 0,
        subscriptionRevenue: subscriptionRevenue[0]?.total || 0,
        monthlyRevenue: combinedMonthly,
        ...(dailyRevenue ? { dailyRevenue } : {}),
        topProviders,
        recentTransactions: transactions,
        planDistribution: planDist.map((p) => ({ name: p._id, value: p.value }))
      }
    });
  } catch (error) {
    logger.error('Revenue Data Error:', { error: error.message });
    serverError(res);
  }
};

/**
 * GET /api/admin/verifications?status&search&from&to&page&limit
 */
const getVerifications = async (req, res) => {
  try {
    const { status } = req.query;
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });

    const query = {};
    if (status) query.overallStatus = status;
    applyDateRange(query, req.query, 'createdAt');

    const search = getSearch(req.query);
    if (search) {
      const userIds = await userIdsByContact(search);
      const providers = await ServiceProvider.find({
        $or: [{ businessName: rx(search) }, { name: rx(search) }, { userId: { $in: userIds } }]
      })
        .select('_id')
        .limit(500)
        .lean();
      query.providerId = { $in: providers.map((p) => p._id) };
    }

    const [verifications, total] = await Promise.all([
      ProviderVerification.find(query)
        .populate({
          path: 'providerId',
          select: 'businessName name userId',
          populate: { path: 'userId', select: 'email phone' }
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ProviderVerification.countDocuments(query)
    ]);

    const providerIds = verifications.map((v) => v.providerId?._id).filter(Boolean);
    const providerServices = await ProviderService.find({ providerId: { $in: providerIds } });
    const serviceByProvider = new Map(providerServices.map((s) => [String(s.providerId), s]));

    const formattedVerifications = verifications.map((v) => {
      const obj = v.toObject();
      const service = v.providerId ? serviceByProvider.get(String(v.providerId._id)) : null;
      return {
        ...obj,
        documents: (obj.documents || []).map((d) => ({ ...d, submittedAt: d.uploadedAt || v.createdAt })),
        service: service?.mainService?.name || 'N/A',
        submittedAt: v.createdAt,
        status: v.overallStatus
      };
    });

    res.json({ success: true, data: formattedVerifications, pagination: buildPagination(total, page, limit) });
  } catch (error) {
    logger.error('Get verifications error:', { error: error.message });
    serverError(res);
  }
};

/** Apply an overall verification decision to a provider + notify them. */
const syncProviderAndNotify = async (verification, status, reason) => {
  const provider = await ServiceProvider.findByIdAndUpdate(verification.providerId, {
    verificationStatus: status,
    isVerified: status === 'approved'
  });
  if (provider && status !== 'pending') {
    await createNotification({
      userId: provider.userId,
      title: status === 'approved' ? 'Verification Approved' : 'Verification Rejected',
      message:
        status === 'approved'
          ? 'Your documents were approved. You can now accept bookings.'
          : `Your verification was rejected${reason ? ': ' + reason : ''}. Please upload corrected documents.`,
      category: 'verification',
      type: status === 'approved' ? 'success' : 'error',
      actionUrl: '/service-provider/verification'
    });
  }
  return provider;
};

const updateVerification = async (req, res) => {
  try {
    const { status, reason } = req.body;

    const verification = await ProviderVerification.findById(req.params.id);
    if (!verification) {
      return res.status(404).json({ success: false, message: 'Verification not found' });
    }

    verification.overallStatus = status;
    verification.rejectionReason = status === 'rejected' ? reason || undefined : undefined;
    verification.reviewedBy = req.user.id;
    verification.reviewedAt = new Date();
    // Documents still awaiting a decision follow the overall decision (per-document decisions are kept)
    if (status !== 'pending') {
      verification.documents.forEach((d) => {
        if (d.status === 'pending') {
          d.status = status;
          d.reviewedAt = new Date();
          if (status === 'rejected') d.rejectionReason = reason || undefined;
        }
      });
    }
    verification.updatedAt = new Date();
    await verification.save();

    await syncProviderAndNotify(verification, status, reason);

    res.json({ success: true, data: await verification.populate('providerId') });
  } catch (error) {
    logger.error('Update verification error:', { error: error.message });
    serverError(res);
  }
};

module.exports = {
  getDashboardStats,
  getAllUsers,
  getAllProviders,
  getAllSeekers,
  updateUserStatus,
  getAllBookings,
  getRevenueData,
  getVerifications,
  updateVerification,
  syncProviderAndNotify
};
