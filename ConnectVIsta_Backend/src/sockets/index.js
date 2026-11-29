/**
 * Socket.IO bootstrap shared by server.js and the integration tests:
 * creates the server on top of an http.Server, authenticates every handshake against the database
 * (valid JWT + active user + current tokenVersion) and registers the chat events.
 */
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const logger = require('../utils/logger');
const socketManager = require('../utils/socketManager');
const { isOriginAllowed } = require('../middleware/security');
const registerChatSocket = require('./chatSocket');

// Socket authentication: valid, unexpired JWT of an existing, active user
const socketAuth = async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication token required'));

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const user = await User.findById(decoded.id).select('role isActive tokenVersion').lean();
    if (!user || user.isActive === false) return next(new Error('User not found'));
    if ((decoded.tv || 0) !== (user.tokenVersion || 0)) return next(new Error('Session expired'));

    socket.user = { _id: user._id, role: user.role };
    next();
  } catch (error) {
    next(new Error('Invalid authentication token'));
  }
};

const createSocketServer = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, cb) => cb(null, isOriginAllowed(origin)),
      credentials: true,
      methods: ['GET', 'POST']
    },
    maxHttpBufferSize: 1e5, // 100KB
    pingInterval: 25000,
    pingTimeout: 20000
  });
  socketManager.setIO(io);

  io.use(socketAuth);

  io.on('connection', (socket) => {
    socketManager.addUserSocket(socket.user._id, socket.id);
    registerChatSocket(socket);
    socket.on('disconnect', () => socketManager.removeUserSocket(socket.id));
    socket.on('error', (error) => logger.warn('Socket error', { error: error && error.message }));
  });

  return io;
};

module.exports = { createSocketServer, socketAuth };
