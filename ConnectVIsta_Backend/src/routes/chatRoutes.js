const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chatController');
const auth = require('../middleware/auth');
const { validate, validateParams, schemas } = require('../middleware/validate');

// All chat routes are protected
router.use(auth());

router.get('/conversations', chatController.getConversations);
router.post('/send', validate(schemas.sendMessage), chatController.sendMessage);
router.post('/:bookingId/read', validateParams(['bookingId']), chatController.markRead);
router.get('/:bookingId', chatController.getMessages);

module.exports = router;
