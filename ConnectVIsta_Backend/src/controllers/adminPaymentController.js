/**
 * Admin: refunds for captured payments that could not be applied, and provider payout processing.
 */
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const { buildInvoiceDetail } = require('../services/invoiceDetail');
const PayoutRequest = require('../models/PayoutRequest');
const ServiceProvider = require('../models/ServiceProvider');
const WalletTransaction = require('../models/WalletTransaction');
const catchAsync = require('../utils/catchAsync');
const logger = require('../utils/logger');
const { escapeRegex, parsePagination } = require('../utils/pagination');
const { applyDateRange, buildPagination } = require('../utils/dateRange');
const { createNotification } = require('../services/notificationService');
const paymentService = require('../services/paymentService');

const OBJECT_ID = /^[a-f\d]{24}$/i;

/**
 * GET /api/admin/payments/refund-required?status=open|processing|failed|all&from&to&page&limit
 * Captured payments that must be returned to the customer (default: still open, i.e. not refunded).
 */
exports.listRefundRequired = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = { status: 'success' };
  const view = req.query.status || 'open';
  if (view === 'open') filter.refundRequired = true;
  else if (view === 'processing' || view === 'failed') {
    filter.refundRequired = true;
    filter.refundStatus = view;
  } else if (view === 'refunded') filter.refundStatus = 'refunded';
  else filter.$or = [{ refundRequired: true }, { refundStatus: { $exists: true } }];
  applyDateRange(filter, req.query, 'createdAt');

  const [payments, total] = await Promise.all([
    Payment.find(filter)
      .populate('userId', 'email phone')
      .select('-razorpaySignature')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter)
  ]);

  res.json({ success: true, data: payments, pagination: buildPagination(total, page, limit) });
});

/**
 * POST /api/admin/payments/:id/refund  body { note? }
 * Refunds the full captured amount through Razorpay. Idempotent (repeat calls on a refunded
 * payment return 200 with alreadyRefunded=true; concurrent calls get 409).
 */
exports.refundPayment = catchAsync(async (req, res) => {
  const outcome = await paymentService.refundPayment(req.params.id, { adminId: req.user.id, note: req.body.note });
  if (outcome.error) {
    return res.status(outcome.error.status).json({ success: false, message: outcome.error.message });
  }
  logger.info('Payment refunded by admin', { paymentId: req.params.id, admin: req.user.id });
  res.json({
    success: true,
    message: outcome.alreadyRefunded ? 'Payment was already refunded' : 'Refund initiated successfully',
    data: { payment: outcome.payment, refundId: outcome.refundId, alreadyRefunded: !!outcome.alreadyRefunded }
  });
});

/* ------------------------------------------------------------------------------------------ */
/* Payouts                                                                                     */
/* ------------------------------------------------------------------------------------------ */

/**
 * GET /api/admin/payouts?status=pending|processing|completed|failed&providerId&from&to&page&limit
 */
exports.listPayouts = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};
  if (['pending', 'processing', 'completed', 'failed'].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.providerId) {
    if (!OBJECT_ID.test(String(req.query.providerId))) {
      return res.status(400).json({ success: false, message: 'Invalid providerId' });
    }
    filter.providerId = req.query.providerId;
  }
  applyDateRange(filter, req.query, 'createdAt');

  const [payouts, total, totals] = await Promise.all([
    PayoutRequest.find(filter)
      .populate('providerId', 'name businessName userId')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    PayoutRequest.countDocuments(filter),
    PayoutRequest.aggregate([{ $group: { _id: '$status', amount: { $sum: '$amount' }, count: { $sum: 1 } } }])
  ]);

  res.json({
    success: true,
    data: payouts,
    summary: totals.reduce((acc, t) => ({ ...acc, [t._id]: { count: t.count, amount: t.amount } }), {}),
    pagination: buildPagination(total, page, limit)
  });
});

/**
 * GET /api/admin/payouts/:id -> the payout plus the provider's wallet / bank snapshot and ledger rows.
 */
exports.getPayout = catchAsync(async (req, res) => {
  const payout = await PayoutRequest.findById(req.params.id)
    .populate('providerId', 'name businessName phone walletBalance pendingEarnings totalEarnings bankDetails userId')
    .populate('processedBy', 'email')
    .lean();
  if (!payout) return res.status(404).json({ success: false, message: 'Payout request not found' });
  const ledger = await WalletTransaction.find({ providerId: payout.providerId?._id, type: { $in: ['payout', 'payout_reversal'] } })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();
  res.json({ success: true, data: { ...payout, ledger } });
});

const FROM_STATES = { processing: ['pending'], completed: ['pending', 'processing'], failed: ['pending', 'processing'] };

/**
 * Give the money of a failed payout back to the provider's pending earnings, exactly once.
 * The atomic "$ne + $push" on the provider document is the idempotency guard, so a retry of the
 * PATCH after a crash completes the return without ever crediting twice.
 */
const returnPayoutFunds = async (payout) => {
  const { provider, applied } = await paymentService.creditProviderOnce(
    { _id: payout.providerId },
    `payout:${payout._id}`,
    { pendingEarnings: payout.amount }
  );
  await PayoutRequest.updateOne({ _id: payout._id }, { $set: { fundsReturned: true } });
  if (applied) {
    try {
      await WalletTransaction.create({
        providerId: provider._id,
        type: 'payout_reversal',
        amount: payout.amount,
        balanceAfter: provider.walletBalance,
        description: `Payout of Rs ${payout.amount} failed - funds returned to pending earnings`
      });
    } catch (err) {
      logger.error('Payout reversal ledger row failed', { payoutId: String(payout._id), error: err.message });
    }
  }
  return provider;
};

/**
 * PATCH /api/admin/payouts/:id  body { status: 'processing'|'completed'|'processed'|'failed', note?, transactionReference? }
 * pending -> processing -> completed | failed (pending can jump straight to either). Terminal states are final.
 * 'failed' atomically returns the funds to the provider's pendingEarnings (idempotent).
 */
exports.updatePayout = catchAsync(async (req, res) => {
  const target = req.body.status === 'processed' ? 'completed' : req.body.status;
  const { note, transactionReference } = req.body;

  const set = { status: target, processedBy: req.user.id, processedAt: new Date() };
  if (note) set.remarks = note;
  if (transactionReference) set.transactionReference = transactionReference;
  if (target === 'completed') set.payoutDate = new Date();

  let payout = await PayoutRequest.findOneAndUpdate(
    { _id: req.params.id, status: { $in: FROM_STATES[target] } },
    { $set: set },
    { new: true }
  );

  let resumed = false;
  if (!payout) {
    const existing = await PayoutRequest.findById(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: 'Payout request not found' });
    // Retry of a 'failed' update whose fund return did not finish
    if (target === 'failed' && existing.status === 'failed' && !existing.fundsReturned) {
      payout = existing;
      resumed = true;
    } else if (existing.status === target) {
      return res.json({ success: true, message: `Payout already ${target}`, data: existing });
    } else {
      return res.status(409).json({ success: false, message: `Cannot change a ${existing.status} payout to ${target}` });
    }
  }

  if (target === 'failed') {
    await returnPayoutFunds(payout);
    payout = await PayoutRequest.findById(payout._id);
  }

  if (!resumed) {
    const provider = await ServiceProvider.findById(payout.providerId).select('userId').lean();
    if (provider) {
      const copy = {
        processing: ['Payout In Progress', `Your payout of Rs ${payout.amount} is being processed.`, 'info'],
        completed: ['Payout Completed', `Your payout of Rs ${payout.amount} has been paid to your bank account.${transactionReference ? ` Reference: ${transactionReference}` : ''}`, 'success'],
        failed: ['Payout Failed', `Your payout of Rs ${payout.amount} could not be completed${note ? `: ${note}` : ''}. The amount has been returned to your pending earnings.`, 'error']
      }[target];
      await createNotification({
        userId: provider.userId,
        title: copy[0],
        message: copy[1],
        category: 'payment',
        type: copy[2],
        actionUrl: '/service-provider/wallet',
        metadata: { payoutId: payout._id, status: target }
      });
    }
  }

  res.json({ success: true, message: `Payout marked ${target}`, data: payout });
});

/* ------------------------------------------------------------------------------------------ */
/* Invoices and payments (read-only views)                                                     */
/* ------------------------------------------------------------------------------------------ */


/**
 * GET /api/admin/invoices?status=pending|paid|failed|refunded&method=cash|online&providerId&search&from&to&page&limit
 * `search` matches the invoice number (prefix / substring, case-insensitive).
 */
exports.listInvoices = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};
  if (['pending', 'paid', 'failed', 'refunded'].includes(req.query.status)) filter.paymentStatus = req.query.status;
  if (['cash', 'online'].includes(req.query.method)) filter.paymentMethod = req.query.method;
  if (req.query.providerId) {
    if (!OBJECT_ID.test(String(req.query.providerId))) {
      return res.status(400).json({ success: false, message: 'Invalid providerId' });
    }
    filter.providerId = new mongoose.Types.ObjectId(req.query.providerId); // aggregate does not auto-cast
  }
  if (req.query.search && String(req.query.search).trim()) {
    filter.invoiceNumber = { $regex: escapeRegex(String(req.query.search).trim().slice(0, 40)), $options: 'i' };
  }
  applyDateRange(filter, req.query, 'createdAt');

  const [invoices, total, sums] = await Promise.all([
    Invoice.find(filter)
      .populate('providerId', 'name businessName')
      .populate('seekerId', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
    Invoice.aggregate([
      { $match: filter },
      { $group: { _id: null, gross: { $sum: '$grandTotal' }, fees: { $sum: '$platformFee' } } }
    ])
  ]);

  res.json({
    success: true,
    data: invoices,
    summary: { gross: sums[0]?.gross || 0, platformFees: sums[0]?.fees || 0 },
    pagination: buildPagination(total, page, limit)
  });
});

/** GET /api/admin/invoices/:id -> same shape as GET /api/invoices/:id (audience admin, includes gateway ids). */
exports.getInvoice = catchAsync(async (req, res) => {
  const data = await buildInvoiceDetail(req.params.id, {}, 'admin');
  if (!data) return res.status(404).json({ success: false, message: 'Invoice not found' });
  res.json({ success: true, data });
});

/**
 * GET /api/admin/payments?type=booking|invoice|wallet_topup|subscription&status=success|failed|pending
 *     &refund=required|refunded&search=<razorpay order/payment id>&from&to&page&limit
 */
exports.listPayments = catchAsync(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
  const filter = {};
  if (['booking', 'invoice', 'wallet_topup', 'subscription'].includes(req.query.type)) filter.type = req.query.type;
  if (['success', 'failed', 'pending'].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.refund === 'required') filter.refundRequired = true;
  else if (req.query.refund === 'refunded') filter.refundStatus = 'refunded';
  if (req.query.search && String(req.query.search).trim()) {
    const rx = { $regex: escapeRegex(String(req.query.search).trim().slice(0, 60)), $options: 'i' };
    filter.$or = [{ razorpayPaymentId: rx }, { razorpayOrderId: rx }];
  }
  applyDateRange(filter, req.query, 'createdAt');

  const [payments, total, sums] = await Promise.all([
    Payment.find(filter)
      .populate('userId', 'email phone')
      .select('-razorpaySignature')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $match: { ...filter, status: 'success' } },
      { $group: { _id: null, captured: { $sum: '$amount' } } }
    ])
  ]);

  res.json({
    success: true,
    data: payments,
    summary: { captured: sums[0]?.captured || 0 },
    pagination: buildPagination(total, page, limit)
  });
});

/** GET /api/admin/payments/:id -> the payment plus its invoice / booking references. */
exports.getPayment = catchAsync(async (req, res) => {
  const payment = await Payment.findById(req.params.id)
    .populate('userId', 'email phone role')
    .populate('refundedBy', 'email')
    .populate('invoiceId', 'invoiceNumber grandTotal paymentStatus paymentMethod')
    .select('-razorpaySignature')
    .lean();
  if (!payment) return res.status(404).json({ success: false, message: 'Payment not found' });
  res.json({ success: true, data: payment });
});
