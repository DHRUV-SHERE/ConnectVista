/**
 * Shared chat helpers used by the REST controller and the socket handlers.
 */
const mongoose = require('mongoose');
const Message = require('../models/Message');
const socketManager = require('../utils/socketManager');
const { clearChatNotifications } = require('./notificationService');
const logger = require('../utils/logger');

/**
 * Mark every unread message addressed to `readerId` in the booking as read, tell the other party
 * ('messages_read') and clear the reader's chat notification. Returns the number of messages updated.
 */
const markConversationRead = async ({ bookingId, readerId, otherUserId }) => {
  const readAt = new Date();
  const result = await Message.updateMany(
    {
      bookingId: new mongoose.Types.ObjectId(String(bookingId)),
      receiverId: new mongoose.Types.ObjectId(String(readerId)),
      isRead: false
    },
    { isRead: true, readAt, deliveredAt: readAt }
  );
  const updated = result.modifiedCount || 0;
  if (updated > 0 && otherUserId) {
    socketManager.emitToUser(String(otherUserId), 'messages_read', {
      bookingId: String(bookingId),
      readerId: String(readerId),
      readAt
    });
  }
  // always (cheap, idempotent): the bell badge must not keep a notification for an opened chat
  await clearChatNotifications(readerId, bookingId);
  return updated;
};

/**
 * Called when a user's socket connects: every message waiting for them is now delivered. Senders that
 * are online get one 'messages_delivered' per booking so their ticks update.
 */
const markDeliveredOnConnect = async (userId) => {
  try {
    const pending = await Message.aggregate([
      { $match: { receiverId: new mongoose.Types.ObjectId(String(userId)), deliveredAt: { $exists: false } } },
      { $group: { _id: { bookingId: '$bookingId', senderId: '$senderId' }, ids: { $push: '$_id' } } },
      { $limit: 200 }
    ]);
    if (!pending.length) return;
    const deliveredAt = new Date();
    await Message.updateMany({ _id: { $in: pending.flatMap((p) => p.ids) } }, { deliveredAt });
    pending.forEach((p) => {
      socketManager.emitToUser(String(p._id.senderId), 'messages_delivered', {
        bookingId: String(p._id.bookingId),
        messageIds: p.ids.map(String),
        deliveredAt
      });
    });
  } catch (err) {
    logger.warn('markDeliveredOnConnect failed', { error: err.message });
  }
};

module.exports = { markConversationRead, markDeliveredOnConnect };
