const express = require('express');
const router = express.Router();
const { generateInvoice, getProviderInvoices, getSeekerInvoices, completeOnlinePayment, getInvoiceById, createInvoicePaymentOrder, verifyInvoicePayment } = require('../controllers/invoiceController');
const auth = require('../middleware/auth');
const { validate, validateParams, schemas } = require('../middleware/validate');
const { paymentLimiter } = require('../middleware/security');

// Provider Invoice Routes
router.post('/generate', auth(['provider']), validate(schemas.generateInvoice), generateInvoice);
// DISABLED (410): the simulated QR auto-confirm was replaced by the seeker-paid Razorpay flow below
router.post('/complete-payment/:invoiceId', validateParams(['invoiceId']), auth(['provider']), completeOnlinePayment);
router.get('/provider', auth(['provider']), getProviderInvoices);

// Seeker Invoice Routes
router.get('/seeker', auth(['seeker']), getSeekerInvoices);
router.post('/:id/pay/order', paymentLimiter, validateParams(['id']), auth(['seeker']), createInvoicePaymentOrder);
router.post('/:id/pay/verify', paymentLimiter, validateParams(['id']), auth(['seeker']), validate(schemas.razorpayVerify), verifyInvoicePayment);

// Detail view for either party (seeker or provider); ownership enforced in the query
router.get('/:id', validateParams(['id']), auth(['seeker', 'provider']), getInvoiceById);

module.exports = router;
