const Subscription = require('../models/Subscription');
const ServiceProvider = require('../models/ServiceProvider');
const Payment = require('../models/Payment');
const paymentService = require('../services/paymentService');
const logger = require('../utils/logger');
const { parsePagination, escapeRegex } = require('../utils/pagination');
const { applyDateRange } = require('../utils/dateRange');

const { PLANS } = paymentService;

const isDiscountWindow = (endDate) => {
  const diffInDays = (new Date(endDate) - new Date()) / (1000 * 60 * 60 * 24);
  return diffInDays <= 3 && diffInDays >= -1;
};

// Step 1: Create a Razorpay order for subscription payment.
// The price is computed here on the server and stored with the order.
const createSubscriptionOrder = async (req, res) => {
  try {
    const { plan, duration, isPreSubscription } = req.body;

    if (!PLANS[plan] || !PLANS[plan][duration]) {
      return res.status(400).json({ success: false, message: 'Invalid plan or duration' });
    }

    if (!req.user.providerProfile?.providerId) {
      return res.status(400).json({ success: false, message: 'Provider profile not found' });
    }

    const providerId = req.user.providerProfile.providerId;
    let amount = PLANS[plan][duration];

    // Apply 20% pre-subscription discount if eligible
    if (isPreSubscription) {
      const currentSub = await Subscription.findOne({ providerId, status: 'active' }).select('endDate').lean();
      if (currentSub && isDiscountWindow(currentSub.endDate)) {
        amount = Math.round(amount * 0.8);
      }
    }

    const order = await paymentService.createOrder({
      userId: req.user.id,
      type: 'subscription',
      amount,
      receipt: `sub_${String(providerId).slice(-10)}_${Date.now().toString(36)}`,
      notes: { plan, duration, providerId: providerId.toString() },
      plan,
      duration
    });

    res.json({
      success: true,
      data: {
        orderId: order.id,
        amount,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID
      }
    });
  } catch (error) {
    logger.error('Create subscription order error', { error: error.message });
    res.status(500).json({ success: false, message: 'Could not create payment order' });
  }
};

// Step 2: Verify Razorpay payment and activate subscription.
// plan/duration/amount come from the stored order, never from the request body.
const createSubscription = async (req, res) => {
  try {
    if (!req.user.providerProfile?.providerId) {
      return res.status(400).json({ success: false, message: 'Provider profile not found' });
    }

    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

    const outcome = await paymentService.verifyAndFulfil({
      userId: req.user.id,
      type: 'subscription',
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    });
    if (outcome.error) {
      return res.status(outcome.error.status).json({ success: false, message: outcome.error.message });
    }

    let subscription = outcome.result;
    if (outcome.alreadyProcessed) {
      subscription = await Subscription.findById(outcome.payment.subscriptionId);
    }

    res.json({ success: true, data: subscription });
  } catch (error) {
    logger.error('Verify subscription payment error', { error: error.message });
    res.status(500).json({ success: false, message: 'Payment verification failed' });
  }
};

const getProviderSubscription = async (req, res) => {
  try {
    if (!req.user.providerProfile?.providerId) {
      return res.json({ success: true, data: null });
    }

    const providerId = req.user.providerProfile.providerId;
    const subscription = await Subscription.findOne({ providerId, status: 'active' }).lean();

    const discountEligible = subscription ? isDiscountWindow(subscription.endDate) : false;

    res.json({ success: true, data: subscription, discountEligible });
  } catch (error) {
    logger.error('Subscription controller error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

const cancelSubscription = async (req, res) => {
  try {
    if (!req.user.providerProfile?.providerId) {
      return res.status(400).json({ success: false, message: 'Provider profile not found' });
    }

    const providerId = req.user.providerProfile.providerId;
    await Subscription.updateOne({ providerId, status: 'active' }, { status: 'cancelled' });
    await ServiceProvider.findByIdAndUpdate(providerId, { currentPlan: null, planExpiresAt: null });

    res.json({ success: true, message: 'Subscription cancelled' });
  } catch (error) {
    logger.error('Subscription controller error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

const getAllSubscriptions = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
    // filters: status, plan, duration, from/to (createdAt), search (provider business / owner name)
    const filter = {};
    if (['active', 'cancelled', 'expired'].includes(req.query.status)) filter.status = req.query.status;
    if (['Basic', 'Professional', 'Business', 'Enterprise'].includes(req.query.plan)) filter.plan = req.query.plan;
    if (['monthly', 'yearly'].includes(req.query.duration)) filter.duration = req.query.duration;
    applyDateRange(filter, req.query, 'createdAt');
    if (req.query.search) {
      const rx = new RegExp(escapeRegex(String(req.query.search).slice(0, 100)), 'i');
      const providers = await ServiceProvider.find({ $or: [{ businessName: rx }, { name: rx }] }).select('_id').limit(300).lean();
      filter.providerId = { $in: providers.map((p) => p._id) };
    }

    const subscriptions = await Subscription.find(filter)
      .populate({
        path: 'providerId',
        select: 'businessName name userId',
        populate: { path: 'userId', select: 'email phone' }
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const [total, statusCounts] = await Promise.all([
      Subscription.countDocuments(filter),
      Subscription.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
    ]);
    const counts = { active: 0, cancelled: 0, expired: 0 };
    statusCounts.forEach((c) => { counts[c._id] = c.count; });
    const totalRevenue = await Payment.aggregate([
      { $match: { status: 'success', type: 'subscription' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    const monthlyRevenue = await Payment.aggregate([
      {
        $match: {
          status: 'success',
          type: 'subscription',
          createdAt: { $gte: new Date(new Date().setMonth(new Date().getMonth() - 6)) }
        }
      },
      { $group: { _id: { $month: '$createdAt' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]);

    res.json({
      success: true,
      data: subscriptions,
      totalRevenue: totalRevenue[0]?.total || 0,
      monthlyRevenue,
      counts,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    logger.error('Subscription controller error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

module.exports = {
  createSubscriptionOrder,
  createSubscription,
  getProviderSubscription,
  cancelSubscription,
  getAllSubscriptions
};
