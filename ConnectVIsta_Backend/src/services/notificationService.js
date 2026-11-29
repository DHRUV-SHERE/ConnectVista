/**
 * Central notification creation. Respects the recipient's notificationPreferences
 * (User.notificationPreferences): in-app channel and per-category toggles.
 * 'system', 'verification' and 'admin' notifications are never suppressed.
 */
const Notification = require('../models/Notification');
const User = require('../models/User');
const socketManager = require('../utils/socketManager');
const logger = require('../utils/logger');

const MUTABLE_CATEGORIES = ['booking', 'payment', 'review', 'promotion'];

/** Returns true when the user wants this category/channel (defaults to true on any lookup problem). */
const isAllowed = async (userId, category, channel = 'inApp') => {
  if (!MUTABLE_CATEGORIES.includes(category)) return true;
  try {
    const user = await User.findById(userId).select('notificationPreferences').lean();
    const prefs = user?.notificationPreferences;
    if (!prefs) return category !== 'promotion';
    if (prefs.channels && prefs.channels[channel] === false) return false;
    if (prefs.categories && prefs.categories[category] === false) return false;
    if (!prefs.categories && category === 'promotion') return false;
    return true;
  } catch (err) {
    logger.warn('Notification preference lookup failed', { error: err.message });
    return true;
  }
};

/**
 * createNotification({ userId, title, message, category, type, bookingId, actionUrl, metadata })
 * Returns the saved Notification, or null when suppressed by preferences / on error.
 * Never throws: a failed notification must not fail the business operation.
 */
const createNotification = async (data, { emit = true } = {}) => {
  try {
    const category = data.category || 'system';
    if (!(await isAllowed(data.userId, category))) return null;
    const notification = await Notification.create({ ...data, category });
    if (emit) {
      socketManager.emitToUser(String(data.userId), 'notification:new', notification);
    }
    return notification;
  } catch (err) {
    logger.error('createNotification failed', { error: err.message });
    return null;
  }
};

/** Notify every active admin account (category 'admin'; never preference-gated). */
const notifyAdmins = async (data) => {
  try {
    const admins = await User.find({ role: 'admin', isActive: { $ne: false } }).select('_id').lean();
    await Promise.all(admins.map((a) => createNotification({ ...data, userId: a._id, category: 'admin' })));
  } catch (err) {
    logger.error('notifyAdmins failed', { error: err.message });
  }
};

module.exports = { createNotification, notifyAdmins, isAllowed, MUTABLE_CATEGORIES };
