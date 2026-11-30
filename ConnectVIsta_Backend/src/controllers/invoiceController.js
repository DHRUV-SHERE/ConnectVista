const Invoice = require('../models/Invoice');
const Booking = require('../models/Booking');
const ServiceProvider = require('../models/ServiceProvider');
const ServiceSeeker = require('../models/ServiceSeeker');
const WalletTransaction = require('../models/WalletTransaction');
const Payment = require('../models/Payment');
const paymentService = require('../services/paymentService');
const { createNotification } = require('../services/notificationService');
const transactionalEmail = require('../services/transactionalEmail');
const { buildInvoiceDetail } = require('../services/invoiceDetail');
const { record } = require('../utils/statusHistory');
const GlobalSettings = require('../models/GlobalSettings');
const logger = require('../utils/logger');
const catchAsync = require('../utils/catchAsync');
const { parsePagination } = require('../utils/pagination');

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const getProvider = (userId) => ServiceProvider.findOne({ userId });

/**
 * Part of the invoice already collected online as the booking's upfront visiting payment.
 * Uses Booking.visitingPaidAmount (independent of paymentStatus); older bookings fall back to
 * paymentStatus 'visiting-paid' or a captured booking Payment.
 */
const resolveVisitingPaid = async (booking) => {
  if (!booking) return 0;
  const cap = booking.visitingCharge || 0;
  if (booking.visitingPaidAmount > 0) return Math.min(booking.visitingPaidAmount, cap);
  if (booking.paymentStatus === 'visiting-paid') return cap;
  const paid = await Payment.exists({
    bookingId: booking._id,
    type: 'booking',
    status: 'success',
    refundRequired: { $ne: true },
    refundStatus: { $ne: 'refunded' }
  });
  return paid ? cap : 0;
};

// Create Invoice and finalize booking
//
// Ordering (no transactions): the Invoice insert is the lock (unique bookingId index), then the money
// moves, then the booking is finalised. Every later failure compensates (restores the wallet and
// deletes the invoice) so a retry starts clean and a concurrent duplicate never touches the wallet.
exports.generateInvoice = catchAsync(async (req, res) => {
  const { bookingId, items, paymentMethod } = req.body;

  const provider = await getProvider(req.user.id);
  if (!provider) {
    return res.status(404).json({ success: false, message: 'Provider not found' });
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found' });
  }

  // Ownership: a provider may only invoice their own bookings
  if (booking.providerId.toString() !== provider._id.toString()) {
    return res.status(403).json({ success: false, message: 'Not authorized to invoice this booking' });
  }
  if (booking.invoiceId) {
    return res.status(409).json({ success: false, message: 'An invoice already exists for this booking' });
  }
  if (['pending', 'rejected', 'cancelled'].includes(booking.status)) {
    return res.status(400).json({ success: false, message: `Cannot invoice a ${booking.status} booking` });
  }

  // Get global settings for commission
  const settings = (await GlobalSettings.findOne().lean()) || { commissionPercentage: 10 };
  const commissionRate = (settings.commissionPercentage ?? 10) / 100;

  // Calculate totals (server-side, never trust client totals)
  const subTotal = round2(items.reduce((sum, item) => sum + item.amount, 0));
  const visitingCharge = booking.visitingCharge || 0;
  const grandTotal = round2(subTotal + visitingCharge);
  const platformFee = round2(grandTotal * commissionRate);
  const netEarnings = round2(grandTotal - platformFee);
  const visitingPaidAmount = round2(Math.min(await resolveVisitingPaid(booking), grandTotal));
  const amountDue = round2(Math.max(grandTotal - visitingPaidAmount, 0));

  if (paymentMethod === 'cash' && provider.walletBalance < 100) {
    return res.status(400).json({
      success: false,
      message: 'Wallet balance low. Top up at least ₹100 to accept cash payments.'
    });
  }

  // 1) The invoice is the lock: a concurrent duplicate fails here (409) before any money moves
  let invoice;
  try {
    invoice = await Invoice.create({
      bookingId,
      providerId: provider._id,
      seekerId: booking.seekerId,
      items,
      visitingCharge,
      visitingPaidAmount,
      amountDue,
      subTotal,
      platformFee,
      grandTotal,
      netEarnings,
      paymentMethod,
      paymentStatus: paymentMethod === 'cash' ? 'paid' : 'pending'
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ success: false, message: 'An invoice already exists for this booking' });
    }
    throw err;
  }

  // 2) Cash: platform fee is deducted from the provider's prepaid wallet atomically.
  //    The visiting charge the customer already paid online is owed to the provider by the platform,
  //    so it is credited to pending earnings in the same atomic update.
  let walletAfter = provider.walletBalance;
  const restoreWallet = () =>
    ServiceProvider.updateOne(
      { _id: provider._id },
      {
        $inc: {
          walletBalance: platformFee,
          totalEarnings: -grandTotal,
          platformEarnings: -platformFee,
          totalJobsCompleted: -1,
          pendingEarnings: -visitingPaidAmount
        }
      }
    );
  if (paymentMethod === 'cash') {
    let updated;
    try {
      updated = await ServiceProvider.findOneAndUpdate(
        { _id: provider._id, walletBalance: { $gte: platformFee } },
        {
          $inc: {
            walletBalance: -platformFee,
            totalEarnings: grandTotal,
            platformEarnings: platformFee,
            totalJobsCompleted: 1,
            pendingEarnings: visitingPaidAmount
          }
        },
        { new: true }
      );
    } catch (err) {
      await Invoice.deleteOne({ _id: invoice._id });
      throw err;
    }
    if (!updated) {
      await Invoice.deleteOne({ _id: invoice._id });
      return res.status(400).json({
        success: false,
        message: `Insufficient wallet balance for platform fee (₹${platformFee.toFixed(2)}).`
      });
    }
    walletAfter = updated.walletBalance;
  }

  // 3) Finalise the booking. The filter makes this a compare-and-set (still un-invoiced, still invoiceable).
  //    'visiting-paid' is preserved for online invoices: the credit is also kept in visitingPaidAmount.
  const historyEntry = {
    status: 'completed',
    at: new Date(),
    by: 'provider',
    note: `Invoice ${invoice.invoiceNumber} generated (${paymentMethod})`.slice(0, 500)
  };
  const bookingSet = {
    status: 'completed',
    paymentMethod,
    totalPrice: grandTotal,
    platformFee,
    finalWorkDetails: items,
    invoiceId: invoice._id,
    completedAt: new Date(),
    updatedAt: new Date()
  };
  if (visitingPaidAmount > 0) bookingSet.visitingPaidAmount = visitingPaidAmount;
  if (paymentMethod === 'cash') bookingSet.paymentStatus = 'fully-paid';
  else if (booking.paymentStatus !== 'visiting-paid') bookingSet.paymentStatus = 'pending';

  let finalised = null;
  try {
    finalised = await Booking.findOneAndUpdate(
      { _id: booking._id, invoiceId: null, status: { $nin: ['pending', 'rejected', 'cancelled'] } },
      { $set: bookingSet, $push: { statusHistory: historyEntry } },
      { new: true }
    );
  } catch (err) {
    logger.error('Invoice: booking update failed, compensating', { bookingId: String(booking._id), error: err.message });
  }
  if (!finalised) {
    if (paymentMethod === 'cash') await restoreWallet();
    await Invoice.deleteOne({ _id: invoice._id });
    return res.status(409).json({
      success: false,
      message: 'Booking changed while generating the invoice. Please check the booking and try again.'
    });
  }

  if (paymentMethod === 'cash') {
    try {
      await WalletTransaction.create({
        providerId: provider._id,
        type: 'commission_deduction',
        amount: -platformFee,
        balanceAfter: walletAfter,
        bookingId: booking._id,
        invoiceId: invoice._id,
        description: `Platform fee deducted for Cash Payment (Invoice ${invoice.invoiceNumber})`
      });
    } catch (err) {
      // Money and booking are already consistent; only the ledger row is missing
      logger.error('Invoice: wallet ledger row failed', { invoiceId: String(invoice._id), error: err.message });
    }
  }

  // Tell the customer their invoice is ready (never blocks or fails the request)
  try {
    const seeker = await ServiceSeeker.findById(booking.seekerId).select('userId').lean();
    if (seeker?.userId) {
      await createNotification({
        userId: seeker.userId,
        category: 'payment',
        type: 'info',
        bookingId: booking._id,
        title: 'Invoice ready',
        message: paymentMethod === 'cash'
          ? `Invoice ${invoice.invoiceNumber} for ₹${grandTotal} was recorded as paid in cash.`
          : `Invoice ${invoice.invoiceNumber} for ₹${grandTotal} is ready. Pay online from your invoices.`,
        actionUrl: '/user/invoices',
        metadata: { invoiceId: String(invoice._id) }
      });
      transactionalEmail.invoiceReady({
        userId: seeker.userId,
        invoiceNumber: invoice.invoiceNumber,
        amount: grandTotal,
        paid: paymentMethod === 'cash'
      });
    }
  } catch (err) {
    logger.error('Invoice: customer notification failed', { error: err.message });
  }

  res.status(201).json({
    success: true,
    message: 'Invoice generated successfully',
    data: invoice
  });
});

// Simulated QR auto-confirm has been removed: online invoices are only settled by a verified
// Razorpay payment made by the seeker (see createInvoicePaymentOrder / verifyInvoicePayment / webhook).
exports.completeOnlinePayment = (req, res) =>
  res.status(410).json({
    success: false,
    message: 'This endpoint has been removed. Online invoices are paid by the customer via POST /api/invoices/:id/pay/order and /pay/verify.'
  });

/**
 * Amount the seeker still has to pay for an online invoice.
 * The visiting charge collected upfront (invoice.visitingPaidAmount snapshot, else the booking's
 * visitingPaidAmount) is deducted regardless of booking.paymentStatus.
 * Returns { payable, visitingPaid } where payable is in rupees (may be 0 = nothing left to collect).
 */
const computePayable = async (invoice, booking) => {
  let visitingPaid = invoice.visitingPaidAmount;
  if (!(visitingPaid > 0)) visitingPaid = await resolveVisitingPaid(booking ? { ...booking, visitingCharge: invoice.visitingCharge } : null);
  visitingPaid = Math.min(visitingPaid || 0, invoice.grandTotal);
  return { payable: round2(Math.max(invoice.grandTotal - visitingPaid, 0)), visitingPaid };
};

const loadOwnedInvoice = async (req, res) => {
  const seeker = await ServiceSeeker.findOne({ userId: req.user.id }).select('_id name').lean();
  if (!seeker) {
    res.status(404).json({ success: false, message: 'Seeker profile not found' });
    return null;
  }
  // Ownership is enforced in the query itself
  const invoice = await Invoice.findOne({ _id: req.params.id, seekerId: seeker._id });
  if (!invoice) {
    res.status(404).json({ success: false, message: 'Invoice not found' });
    return null;
  }
  return { seeker, invoice };
};

/**
 * Step 1: seeker creates a Razorpay order for an online invoice (server-computed amount).
 * @route POST /api/invoices/:id/pay/order
 */
exports.createInvoicePaymentOrder = catchAsync(async (req, res) => {
  const owned = await loadOwnedInvoice(req, res);
  if (!owned) return;
  const { invoice } = owned;

  if (invoice.paymentMethod !== 'online') {
    return res.status(400).json({ success: false, message: 'This invoice is settled in cash, not online' });
  }
  if (invoice.paymentStatus !== 'pending') {
    return res.status(400).json({ success: false, message: `Invoice is already ${invoice.paymentStatus}` });
  }

  const booking = await Booking.findById(invoice.bookingId).select('paymentStatus visitingPaidAmount visitingCharge').lean();
  const { payable } = await computePayable(invoice, booking);

  // Nothing left to collect (the upfront visiting charge covered the whole invoice): settle without Razorpay
  if (payable <= 0) {
    const payment = await Payment.create({
      userId: req.user.id,
      type: 'invoice',
      amount: 0,
      status: 'pending',
      method: 'razorpay',
      invoiceId: invoice._id,
      bookingId: invoice.bookingId
    });
    await paymentService.fulfil(payment, { razorpayPaymentId: `free_${invoice._id}`, razorpaySignature: 'n/a' });
    return res.json({
      success: true,
      data: { invoiceId: invoice._id, amount: 0, currency: 'INR', paid: true }
    });
  }

  // Razorpay cannot charge less than Rs 1: a positive remainder below that is rounded UP to Rs 1
  const amount = Math.max(payable, 1);

  // Reuse a recent open order for the same amount (double clicks / page reloads)
  const recent = await Payment.findOne({
    userId: req.user.id,
    type: 'invoice',
    invoiceId: invoice._id,
    status: 'pending',
    amount,
    createdAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) }
  }).sort({ createdAt: -1 });
  if (recent && recent.razorpayOrderId) {
    return res.json({
      success: true,
      data: {
        orderId: recent.razorpayOrderId,
        amount,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID,
        invoiceId: invoice._id,
        invoiceNumber: invoice.invoiceNumber
      }
    });
  }

  const order = await paymentService.createOrder({
    userId: req.user.id,
    type: 'invoice',
    amount,
    receipt: `inv_${invoice._id.toString().slice(-12)}_${Date.now().toString(36)}`,
    notes: { invoiceId: invoice._id.toString(), bookingId: invoice.bookingId.toString() },
    bookingId: invoice.bookingId,
    invoiceId: invoice._id
  });

  res.json({
    success: true,
    data: {
      orderId: order.id,
      amount,
      currency: 'INR',
      keyId: process.env.RAZORPAY_KEY_ID,
      invoiceId: invoice._id,
      invoiceNumber: invoice.invoiceNumber
    }
  });
});

/**
 * Step 2: verify the Razorpay checkout signature, atomically claim the payment and settle the invoice.
 * Idempotent; the webhook may settle the same payment first.
 * @route POST /api/invoices/:id/pay/verify
 */
exports.verifyInvoicePayment = catchAsync(async (req, res) => {
  const owned = await loadOwnedInvoice(req, res);
  if (!owned) return;
  const { invoice } = owned;
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;

  const outcome = await paymentService.verifyAndFulfil({
    userId: req.user.id,
    type: 'invoice',
    invoiceId: invoice._id,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature
  });
  if (outcome.error) {
    return res.status(outcome.error.status).json({ success: false, message: outcome.error.message });
  }

  if (outcome.payment && outcome.payment.refundRequired) {
    return res.status(409).json({
      success: false,
      message: 'This invoice was already settled. Your payment has been flagged and will be refunded.',
      data: { invoiceId: invoice._id, refundRequired: true, razorpayPaymentId: outcome.payment.razorpayPaymentId }
    });
  }

  res.json({
    success: true,
    message: outcome.alreadyProcessed ? 'Payment already verified' : 'Payment verified successfully',
    data: {
      invoiceId: invoice._id,
      paymentStatus: 'paid',
      razorpayPaymentId: outcome.payment.razorpayPaymentId
    }
  });
});

// Get Invoices for Provider
exports.getProviderInvoices = catchAsync(async (req, res) => {
  const provider = await ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean();
  if (!provider) {
    return res.status(404).json({ success: false, message: 'Provider not found' });
  }
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const filter = { providerId: provider._id };

  const [invoices, total] = await Promise.all([
    Invoice.find(filter)
      .populate('seekerId', 'name email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    data: invoices,
    pagination: { total, page, limit, pages: Math.ceil(total / limit) }
  });
});

// Get Invoices for Seeker
exports.getSeekerInvoices = catchAsync(async (req, res) => {
  const seeker = await ServiceSeeker.findOne({ userId: req.user.id }).select('_id').lean();
  if (!seeker) {
    return res.status(404).json({ success: false, message: 'Seeker profile not found' });
  }
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
  const filter = { seekerId: seeker._id };

  const [invoices, total] = await Promise.all([
    Invoice.find(filter)
      .populate('providerId', 'name businessName')
      .populate({ path: 'bookingId', select: 'serviceId bookingDate', populate: { path: 'serviceId', select: 'name' } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter)
  ]);

  res.status(200).json({
    success: true,
    data: invoices,
    pagination: { total, page, limit, pages: Math.ceil(total / limit) }
  });
});

/**
 * Full detail of one invoice (charge breakdown, payments, timeline) for its seeker or provider.
 * Ownership is part of the query: someone else's invoice is a 404, never a 403 (no id probing).
 * @route GET /api/invoices/:id
 */
exports.getInvoiceById = catchAsync(async (req, res) => {
  const isProvider = req.user.role === 'provider';
  const owner = isProvider
    ? await ServiceProvider.findOne({ userId: req.user.id }).select('_id').lean()
    : await ServiceSeeker.findOne({ userId: req.user.id }).select('_id').lean();
  if (!owner) {
    return res.status(404).json({ success: false, message: 'Invoice not found' });
  }
  const scope = isProvider ? { providerId: owner._id } : { seekerId: owner._id };
  const data = await buildInvoiceDetail(req.params.id, scope, isProvider ? 'provider' : 'seeker', req.user.id);
  if (!data) {
    return res.status(404).json({ success: false, message: 'Invoice not found' });
  }
  res.json({ success: true, data });
});
