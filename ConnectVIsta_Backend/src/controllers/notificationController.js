const logger = require('../utils/logger');
const Notification = require('../models/Notification');
const { getCategoryCounts: countsFor, emitCounts } = require('../services/notificationService');

/**
 * Get user's notifications
 * @route GET /api/notifications
 * @access Private
 */
const getNotifications = async (req, res) => {
  try {
    const { category, isRead } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const userId = req.user.id;

    const query = { userId };

    if (category && category !== 'all') {
      query.category = category;
    }

    if (isRead !== undefined) {
      query.isRead = isRead === 'true';
    }

    const skip = (page - 1) * limit;

    const [notifications, total] = await Promise.all([
      Notification.find(query)
        .populate('bookingId', 'bookingDate bookingTime status')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Notification.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: {
        notifications,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      }
    });

  } catch (error) {
    logger.error('Get notifications error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch notifications',
    });
  }
};

/**
 * Get unread notification count
 * @route GET /api/notifications/unread-count
 * @access Private
 */
const getUnreadCount = async (req, res) => {
  try {
    const userId = req.user.id;

    const count = await Notification.countDocuments({
      userId,
      isRead: false
    });

    res.json({
      success: true,
      data: { unreadCount: count }
    });

  } catch (error) {
    logger.error('Get unread count error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch unread count'
    });
  }
};

/**
 * Get category-specific unread counts
 * @route GET /api/notifications/category-counts
 * @access Private
 */
const getCategoryCounts = async (req, res) => {
  try {
    const userId = req.user.id;

    const countsMap = await countsFor(userId);

    res.json({
      success: true,
      data: countsMap
    });

  } catch (error) {
    logger.error('Get category counts error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch category counts'
    });
  }
};

/**
 * Mark all notifications in a category as read
 * @route PATCH /api/notifications/read-category/:category
 * @access Private
 */
const markByCategoryAsRead = async (req, res) => {
  try {
    const { category } = req.params;
    const userId = req.user.id;

    await Notification.updateMany(
      { userId, category, isRead: false },
      { isRead: true, readAt: new Date() }
    );

    // Fresh counts to the caller and to all their other tabs/devices
    const countsMap = (await emitCounts(userId)) || (await countsFor(userId));

    res.json({
      success: true,
      message: `Notifications in ${category} marked as read`,
      data: countsMap
    });

  } catch (error) {
    logger.error('Mark by category error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to mark category as read'
    });
  }
};

/**
 * Mark a notification as read
 * @route PATCH /api/notifications/:id/read
 * @access Private
 */
const markAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const notification = await Notification.findOne({ _id: id, userId });

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found'
      });
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await notification.save();

      // Get updated unread count and emit to user
      await emitCounts(userId);
    }

    res.json({
      success: true,
      message: 'Notification marked as read',
      data: notification
    });

  } catch (error) {
    logger.error('Mark as read error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to mark notification as read'
    });
  }
};

/**
 * Mark all notifications as read
 * @route PATCH /api/notifications/read-all
 * @access Private
 */
const markAllAsRead = async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await Notification.updateMany(
      { userId, isRead: false },
      { isRead: true, readAt: new Date() }
    );

    // Emit updated count (0) to user
    await emitCounts(userId);

    res.json({
      success: true,
      message: `${result.modifiedCount} notifications marked as read`,
      data: { modifiedCount: result.modifiedCount }
    });

  } catch (error) {
    logger.error('Mark all as read error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to mark all notifications as read'
    });
  }
};

/**
 * Delete a notification
 * @route DELETE /api/notifications/:id
 * @access Private
 */
const deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    const notification = await Notification.findOneAndDelete({ _id: id, userId });

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found'
      });
    }

    if (!notification.isRead) await emitCounts(userId);

    res.json({
      success: true,
      message: 'Notification deleted'
    });

  } catch (error) {
    logger.error('Delete notification error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to delete notification'
    });
  }
};

module.exports = {
  getNotifications,
  getUnreadCount,
  getCategoryCounts,
  markByCategoryAsRead,
  markAsRead,
  markAllAsRead,
  deleteNotification
};
