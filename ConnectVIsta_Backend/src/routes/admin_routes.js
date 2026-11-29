const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const adminController = require('../controllers/admin_controller');
const extra = require('../controllers/adminExtraController');
const payments = require('../controllers/adminPaymentController');
const { validate, validateParams, scalarQuery, schemas } = require('../middleware/validate');

// Every admin route requires an authenticated admin
router.use(auth(['admin']));
// ?x=a&x=b / ?x[$ne]=1 would otherwise reach Mongoose as arrays/objects (CastError -> 500)
router.use(scalarQuery);

// Dashboard / stats
router.get('/dashboard/stats', adminController.getDashboardStats);
router.get('/stats/dashboard', extra.getDashboard);

// Users (list endpoints accept search, from, to, page, limit<=100)
router.get('/users', adminController.getAllUsers);
router.get('/providers', adminController.getAllProviders);
router.get('/seekers', adminController.getAllSeekers);
router.post('/users/bulk-status', validate(schemas.bulkUserStatus), extra.bulkUserStatus);
router.patch('/users/:id/status', validateParams(['id']), validate(schemas.userStatus), adminController.updateUserStatus);

// Bookings / revenue
router.get('/bookings', adminController.getAllBookings);
router.get('/revenue', adminController.getRevenueData);

// Verifications
router.get('/verifications', adminController.getVerifications);
router.post('/verifications/bulk', validate(schemas.bulkVerification), extra.bulkVerification);
router.patch('/verifications/:id', validateParams(['id']), validate(schemas.verificationUpdate), adminController.updateVerification);
router.patch(
  '/verifications/:id/documents/:docId',
  validateParams(['id', 'docId']),
  validate(schemas.verificationDocUpdate),
  extra.updateVerificationDocument
);

// Review moderation
router.get('/reviews', extra.getReviews);
router.patch('/reviews/:id/flag', validateParams(['id']), validate(schemas.reviewFlag), extra.flagReview);
router.patch('/reviews/:id/unflag', validateParams(['id']), extra.unflagReview);
router.patch('/reviews/:id/hide', validateParams(['id']), validate(schemas.reviewHide), extra.hideReview);
router.patch('/reviews/:id/unhide', validateParams(['id']), extra.unhideReview);
router.delete('/reviews/:id', validateParams(['id']), extra.deleteReview);

// Service catalog
router.get('/services', extra.listServices);
router.post('/services', validate(schemas.adminServiceCreate), extra.createService);
router.put('/services/:id', validateParams(['id']), validate(schemas.adminServiceUpdate), extra.updateService);
router.delete('/services/:id', validateParams(['id']), extra.deleteService);

// Refunds for captured payments that could not be applied
router.get('/payments/refund-required', payments.listRefundRequired);
router.post('/payments/:id/refund', validateParams(['id']), validate(schemas.refundPayment), payments.refundPayment);

// Provider payouts
router.get('/payouts', payments.listPayouts);
router.patch('/payouts/:id', validateParams(['id']), validate(schemas.payoutUpdate), payments.updatePayout);

// Admin notification feed
router.get('/notifications', extra.getAdminNotifications);

module.exports = router;
