const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const adminController = require('../controllers/admin_controller');
const extra = require('../controllers/adminExtraController');
const payments = require('../controllers/adminPaymentController');
const reports = require('../controllers/reportController');
const AuditLog = require('../models/AuditLog');
const catchAsync = require('../utils/catchAsync');
const { auditAdminActions } = require('../middleware/auditLog');
const { parsePagination, escapeRegex } = require('../utils/pagination');
const { buildPagination, applyDateRange } = require('../utils/dateRange');
const { validate, validateParams, scalarQuery, schemas } = require('../middleware/validate');

// Every admin route requires an authenticated admin
router.use(auth(['admin']));
// ?x=a&x=b / ?x[$ne]=1 would otherwise reach Mongoose as arrays/objects (CastError -> 500)
router.use(scalarQuery);
router.use(auditAdminActions);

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
router.post('/broadcast', validate(schemas.broadcast), extra.broadcast);
router.get('/service-requests', extra.listServiceRequests);
router.patch('/service-requests/:id', validateParams(['id']), validate(schemas.serviceRequestReview), extra.reviewServiceRequest);
router.delete('/services/:id', validateParams(['id']), extra.deleteService);

// Refunds for captured payments that could not be applied
router.get('/payments/refund-required', payments.listRefundRequired);
router.get('/payments', payments.listPayments);
router.post('/payments/:id/refund', validateParams(['id']), validate(schemas.refundPayment), payments.refundPayment);

// Read-only money views
router.get('/payments/:id', validateParams(['id']), payments.getPayment);
router.get('/invoices', payments.listInvoices);
router.get('/invoices/:id', validateParams(['id']), payments.getInvoice);

// Provider payouts
router.get('/payouts', payments.listPayouts);
router.get('/payouts/:id', validateParams(['id']), payments.getPayout);
router.patch('/payouts/:id', validateParams(['id']), validate(schemas.payoutUpdate), payments.updatePayout);

// Reports / complaints raised by seekers and providers
router.get('/reports', reports.adminList);
router.patch('/reports/:id', validateParams(['id']), validate(schemas.reportUpdate), reports.adminUpdate);

// Audit trail of admin actions
router.get('/audit-logs', catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
  const filter = {};
  if (req.query.method && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.query.method)) filter.method = req.query.method;
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(String(req.query.search).slice(0, 100)), 'i');
    filter.$or = [{ action: rx }, { adminEmail: rx }, { targetId: rx }];
  }
  applyDateRange(filter, req.query, 'createdAt');
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter)
  ]);
  res.json({ success: true, data: items, pagination: buildPagination(total, page, limit) });
}));

// Admin notification feed
router.get('/notifications', extra.getAdminNotifications);

module.exports = router;
