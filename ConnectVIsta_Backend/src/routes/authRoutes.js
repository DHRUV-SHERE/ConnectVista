const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const auth = require('../middleware/auth');
const accountController = require('../controllers/accountController');
const { validate, validateParams, schemas } = require('../middleware/validate');
const { authLimiter, signupLimiter, sensitiveLimiter } = require('../middleware/security');

// Public routes (tight rate limits on every credential-handling endpoint)
router.post('/signup', signupLimiter, validate(schemas.signup), authController.signup);
router.post('/login', authLimiter, validate(schemas.login), authController.login);
router.post('/forgot-password', sensitiveLimiter, validate(schemas.forgotPassword), authController.forgotPassword);
router.post('/reset-password', sensitiveLimiter, validate(schemas.resetPassword), authController.resetPassword);
router.post('/verify-email', sensitiveLimiter, validate(schemas.verifyEmail), accountController.verifyEmailChange);
router.post('/refresh-token', authLimiter, authController.refreshToken);
router.post('/logout', authController.logout);
router.post('/logout-all', auth(), authController.logoutAll);

// Protected routes
router.get('/sessions', auth(), accountController.listSessions);
router.delete('/sessions/:id', validateParams(['id']), auth(), accountController.revokeSession);
router.get('/profile', auth(), authController.getProfile);
router.put('/profile', auth(), validate(schemas.authProfileUpdate, 'body', { stripUnknown: false }), authController.updateProfile);
router.put('/change-password', sensitiveLimiter, auth(), validate(schemas.changePassword), authController.changePassword);

module.exports = router;
