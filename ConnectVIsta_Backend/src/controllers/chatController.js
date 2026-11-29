const mongoose = require('mongoose');
const Message = require('../models/Message');
const Booking = require('../models/Booking');
const ServiceSeeker = require('../models/ServiceSeeker');
const ServiceProvider = require('../models/ServiceProvider');
const socketManager = require('../utils/socketManager');
const catchAsync = require('../utils/catchAsync');
const { parsePagination } = require('../utils/pagination');
const { markConversationRead } = require('../services/chatService');
const { notifyChatMessage } = require('../services/notificationService');

/**
 * Load a booking and resolve whether the current user is its seeker or provider.
 * Returns null when the user is not a participant (callers must answer 403).
 */
const getParticipation = async (bookingId, userId) => {
  const booking = await Booking.findById(bookingId)
    .populate('seekerId', 'userId name')
    .populate('providerId', 'userId name businessName')
    .lean();
  if (!booking) return { booking: null };

  const seekerUserId = booking.seekerId?.userId?.toString();
  const providerUserId = booking.providerId?.userId?.toString();
  const isSeeker = seekerUserId === userId;
  const isProvider = providerUserId === userId;
  return { booking, isSeeker, isProvider, seekerUserId, providerUserId };
};

/**
 * Get messages for a specific booking (latest `limit` messages, oldest first)
 */
exports.getMessages = catchAsync(async (req, res) => {
  const { bookingId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    return res.status(400).json({ success: false, message: 'Invalid booking ID' });
  }

  const { booking, isSeeker, isProvider } = await getParticipation(bookingId, req.user.id);
  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found' });
  }
  if (!isSeeker && !isProvider) {
    return res.status(403).json({ success: false, message: 'Not authorized to view messages for this booking' });
  }

  const { limit } = parsePagination(req.query, { defaultLimit: 100, maxLimit: 200 });
  const messages = await Message.find({ bookingId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  messages.reverse();

  // Mark the other party's messages as read (fire and forget)
  Message.updateMany({ bookingId, receiverId: req.user.id, isRead: false }, { isRead: true, readAt: new Date() }).catch(() => {});

  res.status(200).json({ success: true, data: messages });
});

/**
 * Mark the other party's messages in a booking conversation as read
 * @route POST /api/chat/:bookingId/read
 */
exports.markRead = catchAsync(async (req, res) => {
  const { bookingId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    return res.status(400).json({ success: false, message: 'Invalid booking ID' });
  }
  const { booking, isSeeker, isProvider, seekerUserId, providerUserId } = await getParticipation(bookingId, req.user.id);
  if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
  if (!isSeeker && !isProvider) {
    return res.status(403).json({ success: false, message: 'Not authorized for this booking' });
  }
  const readAt = new Date();
  const result = await Message.updateMany(
    { bookingId, receiverId: req.user.id, isRead: false },
    { isRead: true, readAt }
  );
  const updated = result.modifiedCount || 0;
  if (updated > 0) {
    const other = isSeeker ? providerUserId : seekerUserId;
    if (other) socketManager.emitToUser(other, 'messages_read', { bookingId, readerId: req.user.id, readAt });
  }
  res.status(200).json({ success: true, data: { updated } });
});

/**
 * Send a message
 */
exports.sendMessage = catchAsync(async (req, res) => {
  const { bookingId, message, attachments } = req.body;

  const { booking, isSeeker, isProvider, seekerUserId, providerUserId } = await getParticipation(bookingId, req.user.id);
  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found' });
  }
  if (!isSeeker && !isProvider) {
    return res.status(403).json({ success: false, message: 'Not authorized to send messages for this booking' });
  }
  if (['cancelled', 'rejected'].includes(booking.status)) {
    return res.status(400).json({ success: false, message: `Chat is closed for ${booking.status} bookings` });
  }

  const receiverId = isSeeker ? providerUserId : seekerUserId;
  const senderName = isSeeker ? booking.seekerId.name : booking.providerId.businessName || booking.providerId.name;

  const newMessage = await Message.create({
    bookingId,
    senderId: req.user.id,
    receiverId,
    message,
    attachments
  });

  socketManager.emitToUser(receiverId, 'chat:message', {
    bookingId,
    message: newMessage,
    senderName
  });

  res.status(201).json({ success: true, data: newMessage });
});

/**
 * Get all conversations for the current user (single aggregate for last messages: no N+1)
 */
exports.getConversations = catchAsync(async (req, res) => {
  const [seekerProfile, providerProfile] = await Promise.all([
    ServiceSeeker.findOne({ userId: req.user.id }).select('_id').lean(),
    ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean()
  ]);

  const or = [];
  if (seekerProfile) or.push({ seekerId: seekerProfile._id });
  if (providerProfile) or.push({ providerId: providerProfile._id });
  if (or.length === 0) {
    return res.status(200).json({ success: true, data: [] });
  }

  const { limit } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const bookings = await Booking.find({ $or: or })
    .select('seekerId providerId status updatedAt')
    .populate('seekerId', 'name profileImage userId')
    .populate('providerId', 'name businessName profileImage userId')
    .sort({ updatedAt: -1 })
    .limit(limit)
    .lean();

  const bookingIds = bookings.map((b) => b._id);
  const [lastMessages, unread] = await Promise.all([
    Message.aggregate([
      { $match: { bookingId: { $in: bookingIds } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$bookingId', message: { $first: '$message' }, createdAt: { $first: '$createdAt' } } }
    ]),
    Message.aggregate([
      {
        $match: {
          bookingId: { $in: bookingIds },
          receiverId: new mongoose.Types.ObjectId(req.user.id),
          isRead: false
        }
      },
      { $group: { _id: '$bookingId', count: { $sum: 1 } } }
    ])
  ]);
  const lastByBooking = new Map(lastMessages.map((m) => [m._id.toString(), m]));
  const unreadByBooking = new Map(unread.map((m) => [m._id.toString(), m.count]));

  const conversations = bookings
    .map((booking) => {
      const last = lastByBooking.get(booking._id.toString());
      if (!last && !['pending', 'accepted', 'confirmed', 'in-progress'].includes(booking.status)) return null;
      if (!booking.seekerId || !booking.providerId) return null;

      const iAmSeeker = req.user.id === booking.seekerId.userId?.toString();
      const otherUser = iAmSeeker
        ? {
            name: booking.providerId.businessName || booking.providerId.name,
            profileImage: booking.providerId.profileImage,
            userId: booking.providerId.userId
          }
        : { name: booking.seekerId.name, profileImage: booking.seekerId.profileImage, userId: booking.seekerId.userId };

      return {
        bookingId: booking._id,
        status: booking.status,
        otherUser,
        lastMessage: last ? last.message : 'No messages yet',
        lastMessageTime: last ? last.createdAt : booking.updatedAt,
        unreadCount: unreadByBooking.get(booking._id.toString()) || 0
      };
    })
    .filter(Boolean);

  res.status(200).json({ success: true, data: conversations });
});/**
 * Get messages for a specific booking, oldest first.
 *   ?limit=N (default 100, max 200)  latest N messages
 *   ?before=<messageId>              the N messages older than that message (history paging)
 *   ?after=<messageId>               every message newer than that one, up to limit (reconnect resync)
 * Response: { success, data: Message[], pagination: { hasMore } }  (hasMore: older messages exist)
 */
exports.getMessages = catchAsync(async (req, res) => {
  const { bookingId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    return res.status(400).json({ success: false, message: 'Invalid booking ID' });
  }

  const { booking, isSeeker, isProvider, seekerUserId, providerUserId } = await getParticipation(bookingId, req.user.id);
  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found' });
  }
  if (!isSeeker && !isProvider) {
    return res.status(403).json({ success: false, message: 'Not authorized to view messages for this booking' });
  }

  const { limit } = parsePagination(req.query, { defaultLimit: 100, maxLimit: 200 });
  const { before, after } = req.query;
  const filter = { bookingId };
  let messages;
  let hasMore = false;
  if (after) {
    if (!mongoose.Types.ObjectId.isValid(after)) return res.status(400).json({ success: false, message: 'Invalid after cursor' });
    filter._id = { $gt: after };
    messages = await Message.find(filter).sort({ _id: 1 }).limit(limit).lean();
  } else {
    if (before) {
      if (!mongoose.Types.ObjectId.isValid(before)) return res.status(400).json({ success: false, message: 'Invalid before cursor' });
      filter._id = { $lt: before };
    }
    const rows = await Message.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
    hasMore = rows.length > limit;
    messages = rows.slice(0, limit).reverse();
  }

  // Opening the conversation reads the other party's messages (receipts + bell badge update)
  markConversationRead({
    bookingId,
    readerId: req.user.id,
    otherUserId: isSeeker ? providerUserId : seekerUserId
  }).catch(() => {});

  res.status(200).json({ success: true, data: messages, pagination: { hasMore } });
});

/**
 * Mark the other party's messages in a booking conversation as read
 * @route POST /api/chat/:bookingId/read
 */
exports.markRead = catchAsync(async (req, res) => {
  const { bookingId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(bookingId)) {
    return res.status(400).json({ success: false, message: 'Invalid booking ID' });
  }
  const { booking, isSeeker, isProvider, seekerUserId, providerUserId } = await getParticipation(bookingId, req.user.id);
  if (!booking) return res.status(404).json({ success: false, message: 'Booking not found' });
  if (!isSeeker && !isProvider) {
    return res.status(403).json({ success: false, message: 'Not authorized for this booking' });
  }
  const updated = await markConversationRead({
    bookingId,
    readerId: req.user.id,
    otherUserId: isSeeker ? providerUserId : seekerUserId
  });
  res.status(200).json({ success: true, data: { updated } });
});

/**
 * Send a message. Optional `clientId` (<=64 chars) makes retries idempotent: re-sending the same
 * clientId returns the already stored message (200) instead of creating a duplicate.
 * Socket events: receiver gets 'chat:message' { bookingId, message, senderName }; the sender's other
 * tabs get the same event with mine:true; the sender gets 'messages_delivered' once the receiver is online.
 */
exports.sendMessage = catchAsync(async (req, res) => {
  const { bookingId, message, attachments, clientId } = req.body;

  const { booking, isSeeker, isProvider, seekerUserId, providerUserId } = await getParticipation(bookingId, req.user.id);
  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found' });
  }
  if (!isSeeker && !isProvider) {
    return res.status(403).json({ success: false, message: 'Not authorized to send messages for this booking' });
  }
  if (['cancelled', 'rejected'].includes(booking.status)) {
    return res.status(400).json({ success: false, message: `Chat is closed for ${booking.status} bookings` });
  }

  if (clientId) {
    const existing = await Message.findOne({ senderId: req.user.id, clientId }).lean();
    if (existing) return res.status(200).json({ success: true, data: existing, duplicate: true });
  }

  const receiverId = isSeeker ? providerUserId : seekerUserId;
  const senderName = isSeeker ? booking.seekerId.name : booking.providerId.businessName || booking.providerId.name;

  let newMessage;
  try {
    newMessage = await Message.create({
      bookingId,
      senderId: req.user.id,
      receiverId,
      message,
      attachments,
      clientId
    });
  } catch (err) {
    if (err && err.code === 11000 && clientId) {
      const existing = await Message.findOne({ senderId: req.user.id, clientId }).lean();
      if (existing) return res.status(200).json({ success: true, data: existing, duplicate: true });
    }
    throw err;
  }

  const delivered = socketManager.emitToUser(receiverId, 'chat:message', {
    bookingId,
    message: newMessage,
    senderName
  });
  socketManager.emitToUser(req.user.id, 'chat:message', { bookingId, message: newMessage, senderName, mine: true });

  if (delivered) {
    const deliveredAt = new Date();
    newMessage.deliveredAt = deliveredAt;
    Message.updateOne({ _id: newMessage._id }, { deliveredAt })
      .then(() => socketManager.emitToUser(req.user.id, 'messages_delivered', { bookingId: String(bookingId), messageIds: [String(newMessage._id)], deliveredAt }))
      .catch(() => {});
  }

  // Bell entry for the receiver (one per unread burst), deep-linking into the conversation
  const rolePrefix = isSeeker ? 'service-provider' : 'user';
  await notifyChatMessage({
    receiverId,
    bookingId,
    senderName,
    preview: message,
    actionUrl: `/${rolePrefix}/chat/${bookingId}`
  });

  res.status(201).json({ success: true, data: newMessage });
});


