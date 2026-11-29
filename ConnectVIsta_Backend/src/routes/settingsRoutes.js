const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');
const auth = require('../middleware/auth');
const { validate, schemas } = require('../middleware/validate');

// Get settings - Authenticated users only
router.get('/', auth(), settingsController.getSettings);

// Per-user notification preferences (channels + categories)
router.get('/notification-preferences', auth(), settingsController.getNotificationPreferences);
router.put('/notification-preferences', auth(), validate(schemas.notificationPreferences), settingsController.updateNotificationPreferences);

// Update settings - Admin only
router.patch('/', auth(['admin']), validate(schemas.globalSettings), settingsController.updateSettings);

module.exports = router;
