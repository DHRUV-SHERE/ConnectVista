/**
 * Session revocation: delete refresh tokens, bump tokenVersion (kills outstanding access tokens
 * because the auth middleware compares versions) and drop live sockets.
 */
const Token = require('../models/Token');
const User = require('../models/User');
const socketManager = require('../utils/socketManager');

const revokeUserSessions = async (userId, { bumpVersion = true } = {}) => {
  await Token.deleteMany({ userId });
  if (bumpVersion) await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
  socketManager.disconnectUser(String(userId));
};

module.exports = { revokeUserSessions };
