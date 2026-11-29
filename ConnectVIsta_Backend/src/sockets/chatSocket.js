/**
 * Chat realtime events (typing indicator + read receipts), scoped to the participants of a booking.
 *
 * Client -> server (all take { bookingId } and an optional ack callback):
 *   'typing'       relays 'typing'       { bookingId, userId } to the other participant
 *   'stop_typing'  relays 'stop_typing'  { bookingId, userId } to the other participant
 *   'mark_read'    marks the other party's messages read and relays
 *                  'messages_read' { bookingId, readerId, readAt } to them; acks { success, updated }
 *
 * Every event verifies against the DB that the socket's user is the seeker or provider of that
 * booking (cached 60s per user+booking). Non-participants are silently rejected.
 */
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Message = require('../models/Message');
const cache = require('../utils/cache');
const socketManager = require('../utils/socketManager');
const logger = require('../utils/logger');

const OBJECT_ID = /^[a-f\d]{24}$/i;
const PARTICIPANT_TTL = 60 * 1000;
const MAX_EVENTS_PER_SEC = 10;

/** Returns the other participant's userId (string) or null when `userId` is not a participant. */
const resolveCounterpart = async (bookingId, userId) => {
  const key = `chatpart:${bookingId}:${userId}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached || null;

  const booking = await Booking.findById(bookingId)
    .select('seekerId providerId')
    .populate('seekerId', 'userId')
    .populate('providerId', 'userId')
    .lean();
  let other = null;
  if (booking) {
    const seekerUser = booking.seekerId?.userId?.toString();
    const providerUser = booking.providerId?.userId?.toString();
    if (seekerUser === userId) other = providerUser || null;
    else if (providerUser === userId) other = seekerUser || null;
  }
  cache.set(key, other || '', PARTICIPANT_TTL);
  return other;
};

const registerChatSocket = (socket) => {
  const userId = String(socket.user?._id || '');
  let windowStart = Date.now();
  let count = 0;

  // Tiny per-socket flood guard
  const allowed = () => {
    const now = Date.now();
    if (now - windowStart > 1000) {
      windowStart = now;
      count = 0;
    }
    return ++count <= MAX_EVENTS_PER_SEC;
  };

  const handler = (name, fn) => {
    socket.on(name, async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (!allowed()) return reply({ success: false, message: 'Too many events' });
        const bookingId = payload && typeof payload.bookingId === 'string' ? payload.bookingId : '';
        if (!OBJECT_ID.test(bookingId)) return reply({ success: false, message: 'Invalid bookingId' });
        const other = await resolveCounterpart(bookingId, userId);
        if (!other) return reply({ success: false, message: 'Not a participant of this booking' });
        await fn({ bookingId, other, reply });
      } catch (err) {
        logger.warn('Chat socket handler error', { event: name, error: err.message });
        reply({ success: false, message: 'Server error' });
      }
    });
  };

  handler('typing', async ({ bookingId, other, reply }) => {
    socketManager.emitToUser(other, 'typing', { bookingId, userId });
    reply({ success: true });
  });

  handler('stop_typing', async ({ bookingId, other, reply }) => {
    socketManager.emitToUser(other, 'stop_typing', { bookingId, userId });
    reply({ success: true });
  });

  handler('mark_read', async ({ bookingId, other, reply }) => {
    const readAt = new Date();
    const result = await Message.updateMany(
      {
        bookingId: new mongoose.Types.ObjectId(bookingId),
        receiverId: new mongoose.Types.ObjectId(userId),
        isRead: false
      },
      { isRead: true, readAt }
    );
    const updated = result.modifiedCount || 0;
    if (updated > 0) {
      socketManager.emitToUser(other, 'messages_read', { bookingId, readerId: userId, readAt });
    }
    reply({ success: true, updated });
  });
};

module.exports = registerChatSocket;
module.exports.resolveCounterpart = resolveCounterpart;
