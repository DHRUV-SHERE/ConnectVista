const GlobalSettings = require('../models/GlobalSettings');
const User = require('../models/User');
const ServiceProvider = require('../models/ServiceProvider');
const ProviderSettings = require('../models/ProviderSettings');
const Subscription = require('../models/Subscription');
const catchAsync = require('../utils/catchAsync');

/**
 * Get user/provider-specific settings along with global settings
 */
exports.getSettings = catchAsync(async (req, res) => {
  const userId = req.user.id;
  
  // Fetch user data
  const user = await User.findById(userId).select('email phone');
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  // Fetch provider data if user is a provider
  const provider = await ServiceProvider.findOne({ userId }).select(
    'name businessName businessAddress businessRegistration'
  );

  // Fetch provider settings
  let providerSettings = null;
  if (provider) {
    providerSettings = await ProviderSettings.findOne({ providerId: provider._id });
    
    // Create default provider settings if not exists
    if (!providerSettings) {
      providerSettings = await ProviderSettings.create({ providerId: provider._id });
    }
  }

  let currentPlan = null;
  let recentInvoices = [];
  if (provider) {
    const subs = await Subscription.find({ providerId: provider._id }).sort({ createdAt: -1 }).limit(5).lean();
    const active = subs.find((s) => s.status === 'active' && (!s.endDate || new Date(s.endDate) > new Date()));
    if (active) currentPlan = { plan: active.plan, amount: active.amount, duration: active.duration, endDate: active.endDate };
    recentInvoices = subs.map((s) => ({ plan: s.plan, amount: s.amount, status: s.status === 'active' || s.status === 'expired' ? 'success' : s.status, createdAt: s.createdAt }));
  }

  // Fetch global settings
  let globalSettings = await GlobalSettings.findOne();
  if (!globalSettings) {
    globalSettings = await GlobalSettings.create({});
  }

  res.status(200).json({
    success: true,
    data: {
      user: {
        email: user.email,
        phone: user.phone
      },
      provider: provider || {},
      settings: providerSettings || {},
      billing: {
        currentPlan,
        paymentMethod: null,
        recentInvoices
      },
      global: globalSettings
    }
  });
});

const PREF_DEFAULTS = {
  channels: { inApp: true, email: true, push: true, sms: false },
  categories: { booking: true, payment: true, review: true, chat: true, promotion: false }
};
// 'system', 'verification' and 'admin' notifications are always delivered
const PREF_LOCKED = ['system', 'verification'];

const shapePrefs = (stored) => ({
  channels: { ...PREF_DEFAULTS.channels, ...((stored && stored.channels) || {}) },
  categories: { ...PREF_DEFAULTS.categories, ...((stored && stored.categories) || {}) },
  locked: PREF_LOCKED
});

/**
 * Get own notification preferences
 * @route GET /api/settings/notification-preferences
 */
exports.getNotificationPreferences = catchAsync(async (req, res) => {
  const user = await User.findById(req.user.id).select('notificationPreferences').lean();
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.status(200).json({ success: true, data: shapePrefs(user.notificationPreferences) });
});

/**
 * Update own notification preferences (partial update; unknown keys are stripped by validation)
 * @route PUT /api/settings/notification-preferences
 */
exports.updateNotificationPreferences = catchAsync(async (req, res) => {
  const set = {};
  for (const group of ['channels', 'categories']) {
    for (const [key, value] of Object.entries(req.body[group] || {})) {
      set[`notificationPreferences.${group}.${key}`] = value;
    }
  }
  const user = await User.findByIdAndUpdate(req.user.id, { $set: set }, { new: true }).select('notificationPreferences').lean();
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.status(200).json({
    success: true,
    message: 'Notification preferences updated',
    data: shapePrefs(user.notificationPreferences)
  });
});

/**
 * Update global settings (Admin only)
 */
exports.updateSettings = catchAsync(async (req, res) => {
  const { commissionPercentage, minPayoutAmount, visitingFee } = req.body;
  
  let settings = await GlobalSettings.findOne();
  
  if (!settings) {
    settings = new GlobalSettings();
  }

  if (commissionPercentage !== undefined) settings.commissionPercentage = commissionPercentage;
  if (minPayoutAmount !== undefined) settings.minPayoutAmount = minPayoutAmount;
  if (visitingFee !== undefined) settings.visitingFee = visitingFee;
  
  settings.updatedBy = req.user.id;
  await settings.save();

  res.status(200).json({
    success: true,
    message: 'Global settings updated successfully',
    data: settings
  });
});
