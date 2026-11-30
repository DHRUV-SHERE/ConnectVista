/**
 * Central notification creation. Respects the recipient's notificationPreferences
 * (User.notificationPreferences): in-app channel and per-category toggles.
 * 'system', 'verification' and 'admin' notifications are never suppressed.
 */
const Notification = require('../models/Notification');
const User = require('../models/User');
const socketManager = require('../utils/socketManager');
const logger = require('../utils/logger');

const MUTABLE_CATEGORIES = ['booking', 'payment', 'review', 'chat', 'promotion'];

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

const mongoose = require('mongoose');

const CATEGORIES = ['booking', 'payment', 'verification', 'system', 'promotion', 'review', 'admin', 'chat'];

/** Unread counts per category plus a 'total'. */
const getCategoryCounts = async (userId) => {
  const rows = await Notification.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(String(userId)), isRead: false } },
    { $group: { _id: '$category', count: { $sum: 1 } } }
  ]);
  const counts = { total: 0 };
  CATEGORIES.forEach((c) => { counts[c] = 0; });
  rows.forEach((r) => {
    counts[r._id] = r.count;
    counts.total += r.count;
  });
  return counts;
};

/** Push fresh unread counts to every live socket of the user (keeps all tabs/devices in sync). */
const emitCounts = async (userId) => {
  try {
    const counts = await getCategoryCounts(userId);
    socketManager.emitToUser(String(userId), 'notification:counts', counts);
    return counts;
  } catch (err) {
    logger.warn('emitCounts failed', { error: err.message });
    return null;
  }
};

/**
 * One in-app notification per unread burst of chat messages in a booking: later messages do not add
 * more bell entries until the first one is read. Never throws.
 */
const notifyChatMessage = async ({ receiverId, bookingId, senderName, preview, actionUrl }) => {
  try {
    const exists = await Notification.exists({ userId: receiverId, bookingId, category: 'chat', isRead: false });
    if (exists) return null;
    return await createNotification({
      userId: receiverId,
      bookingId,
      title: `New message from ${senderName || 'your booking contact'}`,
      message: preview.length > 120 ? `${preview.slice(0, 117)}...` : preview,
      category: 'chat',
      type: 'info',
      actionUrl,
      metadata: { kind: 'chat', bookingId }
    });
  } catch (err) {
    logger.warn('notifyChatMessage failed', { error: err.message });
    return null;
  }
};

/** Mark the chat notification(s) of a booking read for a user and refresh their counts. */
const clearChatNotifications = async (userId, bookingId) => {
  try {
    const r = await Notification.updateMany(
      { userId, bookingId, category: 'chat', isRead: false },
      { isRead: true, readAt: new Date() }
    );
    if (r.modifiedCount) await emitCounts(userId);
  } catch (err) {
    logger.warn('clearChatNotifications failed', { error: err.message });
  }
};

module.exports = {
  createNotification,
  notifyAdmins,
  isAllowed,
  MUTABLE_CATEGORIES,
  CATEGORIES,
  getCategoryCounts,
  emitCounts,
  notifyChatMessage,
  clearChatNotifications
};
