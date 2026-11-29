const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');
const auth = require('../middleware/auth');
const account = require('../controllers/accountController');
const authController = require('../controllers/authController');
const { sensitiveLimiter } = require('../middleware/security');
const { validate, schemas } = require('../middleware/validate');

// Get settings - Authenticated users only
router.get('/', auth(), settingsController.getSettings);

// Per-user notification preferences (channels + categories)
router.get('/notification-preferences', auth(), settingsController.getNotificationPreferences);
router.put('/notification-preferences', auth(), validate(schemas.notificationPreferences), settingsController.updateNotificationPreferences);

// Account self-service (seekers and providers)
router.put('/profile', auth(), validate(schemas.accountProfile), account.updateAccountProfile);
router.put('/password', sensitiveLimiter, auth(), validate(schemas.changePassword), authController.changePassword);
router.put('/email', sensitiveLimiter, auth(), validate(schemas.changeEmail), account.changeEmail);
router.get('/download-data', sensitiveLimiter, auth(), account.downloadData);
router.delete('/account', sensitiveLimiter, auth(), validate(schemas.deleteAccount), account.deleteAccount);

// Update settings - Admin only
router.patch('/', auth(['admin']), validate(schemas.globalSettings), settingsController.updateSettings);

module.exports = router;
