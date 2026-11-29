const mongoose = require('mongoose');
const logger = require('../utils/logger');

let listenersAttached = false;

const attachListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on('connected', () => logger.info('Mongoose connected to DB'));
  mongoose.connection.on('error', (err) => logger.error('Mongoose connection error', { error: err.message }));
  mongoose.connection.on('disconnected', () => logger.warn('Mongoose disconnected from DB'));
  mongoose.connection.on('reconnected', () => logger.info('Mongoose reconnected to DB'));
};

const connectDB = async () => {
  const mongoURI = process.env.MONGODB_URI || (process.env.NODE_ENV === 'production' ? '' : 'mongodb://localhost:27017/connectvista');
  if (!mongoURI) {
    logger.error('MONGODB_URI is not set');
    process.exit(1);
  }

  attachListeners();

  try {
    const conn = await mongoose.connect(mongoURI, {
      maxPoolSize: parseInt(process.env.MONGO_MAX_POOL, 10) || 10,
      minPoolSize: 1,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 10000,
      heartbeatFrequencyMS: 15000,
      retryWrites: true,
      autoIndex: process.env.AUTO_INDEX !== 'false'
    });
    logger.info('MongoDB connected', { host: conn.connection.host, db: conn.connection.name });
    return conn;
  } catch (error) {
    logger.error('MongoDB connection error', { name: error.name, error: error.message });
    // Let the platform (Render) restart the service instead of running half-alive
    process.exit(1);
  }
};

const disconnectDB = async () => {
  try {
    await mongoose.connection.close(false);
    logger.info('Mongoose connection closed');
  } catch (e) {
    logger.error('Error closing mongoose connection', { error: e.message });
  }
};

module.exports = connectDB;
module.exports.disconnectDB = disconnectDB;
