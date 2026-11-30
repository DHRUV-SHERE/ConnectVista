const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chatController');
const auth = require('../middleware/auth');
const rateLimit = require('express-rate-limit');
const { chatUpload } = require('../middleware/chatUpload');
const { validate, validateParams, schemas } = require('../middleware/validate');

// 30 attachment uploads per user per 10 minutes
const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.user && req.user.id) || req.ip,
  validate: { keyGeneratorIpFallback: false },
  message: { success: false, message: 'Too many uploads. Please wait a few minutes.' }
});

// All chat routes are protected
router.use(auth());

router.get('/conversations', chatController.getConversations);
router.post('/:bookingId/upload', uploadLimiter, chatController.checkChatAccess, chatUpload, chatController.uploadAttachment);
router.post('/send', validate(schemas.sendMessage), chatController.sendMessage);
router.post('/:bookingId/read', validateParams(['bookingId']), chatController.markRead);
router.get('/:bookingId', chatController.getMessages);

module.exports = router;
