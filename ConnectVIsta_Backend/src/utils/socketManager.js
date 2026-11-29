/**
 * Socket Manager Utility
 * Tracks Socket.IO connections per user (multiple tabs/devices supported)
 * and provides helpers for emitting events.
 *
 * NOTE: state lives in process memory, so this assumes a single instance (Render free/starter).
 * To scale horizontally add the socket.io Redis adapter and move the map into Redis.
 */
const logger = require('./logger');

let io = null;
const userSockets = new Map(); // userId -> Set<socketId>

const setIO = (socketIO) => {
  io = socketIO;
};

const getIO = () => {
  if (!io) logger.warn('Socket.IO not initialized');
  return io;
};

const addUserSocket = (userId, socketId) => {
  if (!userId || !socketId) return;
  const key = userId.toString();
  if (!userSockets.has(key)) userSockets.set(key, new Set());
  userSockets.get(key).add(socketId);
  logger.debug('Socket mapped', { userId: key, socketId });
};

const removeUserSocket = (socketId) => {
  for (const [userId, sockets] of userSockets.entries()) {
    if (sockets.delete(socketId)) {
      if (sockets.size === 0) userSockets.delete(userId);
      logger.debug('Socket unmapped', { userId, socketId });
      return userId;
    }
  }
  return null;
};

const getUserSocketIds = (userId) => Array.from(userSockets.get(userId.toString()) || []);
// Backward compatible: first socket id or null
const getUserSocketId = (userId) => getUserSocketIds(userId)[0] || null;

const isUserOnline = (userId) => userSockets.has(userId.toString());

const emitToUser = (userId, event, data) => {
  if (!io) {
    logger.warn('Socket.IO not initialized, cannot emit event');
    return false;
  }
  const ids = getUserSocketIds(userId);
  if (ids.length === 0) return false;
  ids.forEach((id) => io.to(id).emit(event, data));
  return true;
};

const emitToUsers = (userIds, event, data) => {
  let sentCount = 0;
  userIds.forEach((userId) => {
    if (emitToUser(userId, event, data)) sentCount++;
  });
  return sentCount;
};

const broadcast = (event, data) => {
  if (io) io.emit(event, data);
};

/** Force-disconnect every live socket of a user (suspension / logout-all). */
const disconnectUser = (userId) => {
  if (!io || !userId) return 0;
  const ids = getUserSocketIds(userId);
  ids.forEach((id) => {
    const s = io.sockets && io.sockets.sockets && io.sockets.sockets.get(id);
    if (s) s.disconnect(true);
  });
  return ids.length;
};

const getConnectedUsersCount = () => userSockets.size;
const getConnectedUsers = () => Array.from(userSockets.keys());

module.exports = {
  setIO,
  getIO,
  addUserSocket,
  removeUserSocket,
  getUserSocketId,
  getUserSocketIds,
  isUserOnline,
  emitToUser,
  emitToUsers,
  broadcast,
  disconnectUser,
  getConnectedUsersCount,
  getConnectedUsers
};
