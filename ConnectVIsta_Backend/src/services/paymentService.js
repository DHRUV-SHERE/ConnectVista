/**
 * Payment orchestration for Razorpay.
 *
 * Flow:
 *   1. createOrder()  -> Razorpay order + a PENDING Payment row that records exactly what the
 *                        server agreed to charge (amount, plan, booking, user). The client can
 *                        never choose these values later.
 *   2. verifyAndFulfil() (client callback) and handleWebhook() (Razorpay -> server) both end in
 *      fulfil(), which atomically claims the Payment (pending -> success, effectState 'claimed').
 *   3. Every effect is IDEMPOTENT on its own (no transactions needed): wallet/earning credits are
 *      guarded by an atomic "$ne + $push" on the provider document, ledger rows and subscriptions are
 *      keyed by a unique paymentId index. After an effect completes the Payment becomes
 *      effectState 'applied'. A crash, a failed effect or a lost race therefore never loses or
 *      duplicates money: verify / webhook simply re-run the effect while effectState === 'claimed'.
 *      Payments without effectState are legacy rows and count as applied.
 *   4. If money was captured but the thing it paid for can no longer take it (cancelled booking,
 *      invoice already settled) the effect sets Payment.refundRequired=true instead of applying it;
 *      admins settle those through /api/admin/payments/refund-required + /:id/refund.
 */
const Payment = require('../models/Payment');
const Booking = require('../models/Booking');
const Invoice = require('../models/Invoice');
const { createNotification, notifyAdmins } = require('./notificationService');
const Subscription = require('../models/Subscription');
const ServiceProvider = require('../models/ServiceProvider');
const WalletTransaction = require('../models/WalletTransaction');
const razorpay = require('../config/razorpay');
const logger = require('../utils/logger');
const { verifyCheckoutSignature, toPaise } = require('../utils/razorpayHelpers');

const CURRENCY = 'INR';
const isDup = (err) => err && err.code === 11000;

const PLANS = {
  Basic: { monthly: 499, yearly: 4999 },
  Professional: { monthly: 999, yearly: 9999 },
  Business: { monthly: 1999, yearly: 19999 },
  Enterprise: { monthly: 4999, yearly: 49999 }
};

const createOrder = async ({ userId, type, amount, receipt, notes = {}, bookingId, invoiceId, plan, duration }) => {
  const order = await razorpay.orders.create({
    amount: toPaise(amount),
    currency: CURRENCY,
    receipt: String(receipt).slice(0, 40), // Razorpay hard limit
    notes
  });

  await Payment.create({
    userId,
    type,
    amount,
    status: 'pending',
    method: 'razorpay',
    razorpayOrderId: order.id,
    bookingId,
    invoiceId,
    plan,
    duration
  });

  return order;
};

/** Flag a captured payment for refund (money received but nothing was applied). */
const flagRefund = async (payment, reason) => {
  await Payment.updateOne({ _id: payment._id }, { $set: { refundRequired: true, refundReason: reason } });
  logger.error('Payment captured but cannot be applied - refund required', {
    paymentId: String(payment._id),
    type: payment.type,
    bookingId: payment.bookingId ? String(payment.bookingId) : undefined,
    invoiceId: payment.invoiceId ? String(payment.invoiceId) : undefined,
    reason
  });
  // Make it visible and actionable for admins (never throws)
  await notifyAdmins({
    title: 'Refund required',
    message: `A captured payment of Rs ${payment.amount} could not be applied (${reason}). Review it under Payments.`,
    type: 'warning',
    actionUrl: '/admin/payments',
    metadata: { kind: 'refund_required', paymentId: payment._id }
  });
  await createNotification({
    userId: payment.userId,
    title: 'Payment will be refunded',
    message: `Your payment of Rs ${payment.amount} could not be applied (${reason}). It has been flagged and will be refunded to your original payment method.`,
    category: 'payment',
    type: 'warning',
    metadata: { kind: 'refund_required', paymentId: payment._id }
  });
};

/**
 * Atomically credit the provider exactly once per payment. The "$ne" filter plus "$push" on the same
 * document is a single atomic operation, so concurrent / replayed calls cannot credit twice, and a
 * crash can never leave "ledger written, balance not credited".
 * Returns { provider, applied } where applied=false means this payment was credited before.
 */
const creditProviderOnce = async (providerFilter, paymentOrKey, inc) => {
  const key = typeof paymentOrKey === 'string' ? paymentOrKey : String(paymentOrKey._id);
  const updated = await ServiceProvider.findOneAndUpdate(
    { ...providerFilter, appliedPaymentIds: { $ne: key } },
    { $inc: inc, $push: { appliedPaymentIds: { $each: [key], $slice: -200 } } },
    { new: true }
  );
  if (updated) return { provider: updated, applied: true };
  const existing = await ServiceProvider.findOne(providerFilter);
  if (!existing) throw new Error('Provider not found for payment credit');
  return { provider: existing, applied: false };
};

/** Insert the ledger row once per (payment, type); a duplicate means it already exists. */
const ledgerOnce = async (row) => {
  try {
    await WalletTransaction.updateOne(
      { paymentId: row.paymentId, type: row.type },
      { $setOnInsert: row },
      { upsert: true }
    );
  } catch (err) {
    if (!isDup(err)) throw err; // concurrent upsert lost the race: the row exists
  }
};

const NOT_PAYABLE = ['cancelled', 'rejected', 'completed'];

const effects = {
  /**
   * Seeker paid the upfront visiting charge. Records Booking.visitingPaidAmount (kept even if
   * paymentStatus later changes) and marks the booking 'visiting-paid'.
   * A booking that is no longer payable never gets marked paid: the payment is flagged for refund.
   */
  async booking(payment, paymentId) {
    const booking = await Booking.findById(payment.bookingId).select('status paymentStatus paymentId visitingCharge');
    if (!booking) {
      await flagRefund(payment, 'Booking no longer exists');
      return { bookingId: payment.bookingId, refundRequired: true };
    }
    // Retry of an effect that already ran for this very payment
    if (booking.paymentId === paymentId && booking.paymentStatus === 'visiting-paid') {
      return { bookingId: payment.bookingId, paymentStatus: 'visiting-paid', razorpayPaymentId: paymentId };
    }

    const updated = await Booking.findOneAndUpdate(
      { _id: payment.bookingId, paymentStatus: 'pending', status: { $nin: NOT_PAYABLE } },
      {
        $set: {
          paymentStatus: 'visiting-paid',
          visitingPaidAmount: booking.visitingCharge || 0,
          paymentId,
          paymentMethod: 'online',
          updatedAt: new Date()
        }
      },
      { new: true }
    );
    if (!updated) {
      await flagRefund(
        payment,
        NOT_PAYABLE.includes(booking.status)
          ? `Booking was ${booking.status} when the payment was captured`
          : `Booking payment status was already '${booking.paymentStatus}'`
      );
      return { bookingId: payment.bookingId, refundRequired: true };
    }
    return { bookingId: payment.bookingId, paymentStatus: 'visiting-paid', razorpayPaymentId: paymentId };
  },

  /**
   * Seeker paid an online invoice. Marks the invoice + booking paid and credits the provider's
   * pending earnings (net of platform commission). Every step is idempotent and keyed by the
   * Payment, so a retry after a partial failure completes the remaining steps only.
   */
  async invoice(payment, paymentId) {
    let invoice = await Invoice.findOneAndUpdate(
      { _id: payment.invoiceId, paymentMethod: 'online', paymentStatus: 'pending' },
      { $set: { paymentStatus: 'paid', paidByPaymentId: payment._id } },
      { new: true }
    );
    if (!invoice) {
      invoice = await Invoice.findById(payment.invoiceId);
      const ours = invoice && invoice.paidByPaymentId && String(invoice.paidByPaymentId) === String(payment._id);
      if (!ours) {
        // Already settled by another payment / refunded / missing: this money must go back
        await flagRefund(payment, invoice ? `Invoice was already ${invoice.paymentStatus}` : 'Invoice no longer exists');
        return { invoiceId: payment.invoiceId, refundRequired: true };
      }
      // else: retry of our own partially-applied effect -> continue below
    }

    await Booking.updateOne(
      { _id: invoice.bookingId },
      { $set: { paymentStatus: 'fully-paid', paymentId, paymentMethod: 'online', updatedAt: new Date() } }
    );

    const { provider, applied } = await creditProviderOnce({ _id: invoice.providerId }, payment, {
      pendingEarnings: invoice.netEarnings,
      totalEarnings: invoice.grandTotal,
      platformEarnings: invoice.platformFee,
      totalJobsCompleted: 1
    });

    await ledgerOnce({
      paymentId: payment._id,
      providerId: provider._id,
      type: 'online_earning',
      amount: invoice.netEarnings,
      balanceAfter: provider.walletBalance,
      bookingId: invoice.bookingId,
      invoiceId: invoice._id,
      description: `Online payment received (Net: Rs ${invoice.netEarnings.toFixed(2)}) for Invoice ${invoice.invoiceNumber} (${paymentId || 'zero-amount'})`
    });

    if (applied) {
      try {
        await createNotification({
          userId: provider.userId,
          bookingId: invoice.bookingId,
          title: 'Payment Received',
          message: `Invoice ${invoice.invoiceNumber} was paid online. Net earnings Rs ${invoice.netEarnings.toFixed(2)} added to your pending payout.`,
          category: 'payment',
          type: 'success',
          actionUrl: '/service-provider/invoices',
          metadata: { invoiceId: invoice._id, amount: invoice.netEarnings }
        });
      } catch (err) {
        logger.warn('Invoice payment notification failed', { error: err.message });
      }
    }

    return { invoiceId: invoice._id, paymentStatus: 'paid', razorpayPaymentId: paymentId };
  },

  async wallet_topup(payment) {
    const { provider } = await creditProviderOnce({ userId: payment.userId }, payment, { walletBalance: payment.amount });
    await ledgerOnce({
      paymentId: payment._id,
      providerId: provider._id,
      type: 'topup',
      amount: payment.amount,
      balanceAfter: provider.walletBalance,
      description: `Wallet top-up via Razorpay (${payment.razorpayPaymentId})`
    });
    const transaction = await WalletTransaction.findOne({ paymentId: payment._id, type: 'topup' }).lean();
    return { newBalance: provider.walletBalance, transaction };
  },

  async subscription(payment, paymentId) {
    const provider = await ServiceProvider.findOne({ userId: payment.userId }).select('_id businessName name');
    if (!provider) throw new Error('Provider not found for subscription');

    let subscription = await Subscription.findOne({ paymentId: payment._id });
    let created = false;
    if (!subscription) {
      // Early renewal extends from the current end date instead of discarding the remaining days
      const current = await Subscription.findOne({
        providerId: provider._id,
        status: 'active',
        endDate: { $gt: new Date() }
      })
        .sort({ endDate: -1 })
        .select('endDate')
        .lean();
      const months = payment.duration === 'yearly' ? 12 : 1;
      const endDate = new Date(current ? current.endDate : Date.now());
      endDate.setMonth(endDate.getMonth() + months);

      try {
        subscription = await Subscription.create({
          providerId: provider._id,
          plan: payment.plan,
          amount: payment.amount,
          duration: payment.duration,
          paymentId: payment._id,
          paymentDetails: {
            transactionId: paymentId,
            method: 'razorpay',
            razorpayOrderId: payment.razorpayOrderId,
            razorpayPaymentId: paymentId
          },
          endDate
        });
        created = true;
      } catch (err) {
        if (!isDup(err)) throw err;
        subscription = await Subscription.findOne({ paymentId: payment._id }); // concurrent run created it
      }
    }

    // All idempotent: supersede older active subscriptions, link the payment, sync the provider
    await Subscription.updateMany(
      { providerId: provider._id, status: 'active', _id: { $ne: subscription._id } },
      { status: 'cancelled' }
    );
    await Payment.updateOne({ _id: payment._id }, { subscriptionId: subscription._id });
    await ServiceProvider.updateOne(
      { _id: provider._id },
      { currentPlan: subscription.plan, planExpiresAt: subscription.endDate }
    );

    // Only the run that actually created the subscription notifies (replays / webhook + client verify stay quiet)
    if (created) {
      const who = provider.businessName || provider.name || 'A provider';
      const planLabel = `${subscription.plan} (${subscription.duration})`;
      await notifyAdmins({
        title: 'New subscription purchased',
        message: `${who} subscribed to the ${planLabel} plan for Rs ${subscription.amount}.`,
        type: 'success',
        actionUrl: '/admin/subscriptions',
        metadata: { kind: 'subscription_purchased', subscriptionId: subscription._id, providerId: provider._id }
      });
      await createNotification({
        userId: payment.userId,
        title: 'Subscription active',
        message: `Your ${planLabel} plan is active until ${subscription.endDate.toISOString().slice(0, 10)}.`,
        category: 'payment',
        type: 'success',
        actionUrl: '/service-provider/subscription',
        metadata: { kind: 'subscription_purchased', subscriptionId: subscription._id }
      });
    }
    return subscription;
  }
};

const runEffect = async (payment) => {
  const result = await effects[payment.type](payment, payment.razorpayPaymentId);
  await Payment.updateOne({ _id: payment._id }, { $set: { effectState: 'applied', effectAppliedAt: new Date() } });
  return result;
};

/**
 * Atomically claim the pending payment and apply its effect (idempotently).
 * Returns { alreadyProcessed, payment, result } or { error }.
 *   - claim won                  -> effect applied now, alreadyProcessed=false
 *   - already success + claimed  -> a previous attempt crashed / is still running: the (idempotent)
 *                                   effect is run again, alreadyProcessed=false with the real result
 *   - already success + applied  -> alreadyProcessed=true
 */
const fulfil = async (payment, { razorpayPaymentId, razorpaySignature }) => {
  const claimed = await Payment.findOneAndUpdate(
    { _id: payment._id, status: 'pending' },
    {
      $set: {
        status: 'success',
        effectState: 'claimed',
        razorpayPaymentId,
        razorpaySignature,
        method: 'razorpay'
      }
    },
    { new: true }
  );

  let current = claimed;
  if (!claimed) {
    current = await Payment.findById(payment._id);
    if (!current) return { error: { status: 404, message: 'Payment not found' } };
    if (current.status !== 'success') {
      return { error: { status: 409, message: `Payment is ${current.status}` } };
    }
    // A different razorpay payment id must never reuse an already-claimed order
    if (razorpayPaymentId && current.razorpayPaymentId && current.razorpayPaymentId !== razorpayPaymentId) {
      return { error: { status: 409, message: 'This order was already paid with a different payment' } };
    }
    if (current.effectState !== 'claimed') {
      return { alreadyProcessed: true, payment: current, result: null };
    }
  }

  // Effects are idempotent, so a concurrent winner and this call converge on the same state.
  // Failures are NOT rolled back: the payment stays 'claimed' and verify/webhook retries re-run it.
  const result = await runEffect(current);
  const fresh = await Payment.findById(current._id);
  return { alreadyProcessed: false, payment: fresh || current, result };
};

/**
 * Confirm with Razorpay that the payment really is captured for this order / amount / currency.
 * Returns an error object or null.
 */
const assertCapturedWithRazorpay = async (payment, razorpayPaymentId, razorpayOrderId) => {
  let remote;
  try {
    remote = await razorpay.payments.fetch(razorpayPaymentId);
  } catch (err) {
    logger.error('Razorpay payment fetch failed', {
      paymentId: razorpayPaymentId,
      error: (err && err.error && err.error.description) || err.message
    });
    const notFound = err && (err.statusCode === 400 || err.statusCode === 404);
    return notFound
      ? { status: 400, message: 'Payment not found at the payment gateway' }
      : { status: 502, message: 'Could not confirm the payment with the gateway. Please retry shortly.' };
  }
  if (!remote || remote.order_id !== razorpayOrderId) {
    return { status: 400, message: 'Payment does not belong to this order' };
  }
  if (remote.currency !== CURRENCY || Number(remote.amount) !== toPaise(payment.amount)) {
    logger.error('Razorpay amount/currency mismatch', { orderId: razorpayOrderId });
    return { status: 400, message: 'Payment amount does not match the order' };
  }
  if (remote.status !== 'captured') {
    return { status: 409, message: `Payment is not captured yet (status: ${remote.status})` };
  }
  return null;
};

/**
 * Client-side verification endpoint helper.
 * `expect` pins the order to the resource being paid (type + userId [+ bookingId]).
 */
const verifyAndFulfil = async ({ userId, type, bookingId, invoiceId, razorpayOrderId, razorpayPaymentId, razorpaySignature }) => {
  const query = { razorpayOrderId, userId, type };
  if (bookingId) query.bookingId = bookingId;
  if (invoiceId) query.invoiceId = invoiceId;
  const payment = await Payment.findOne(query);
  if (!payment) return { error: { status: 404, message: 'Payment order not found' } };

  if (!verifyCheckoutSignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
    return { error: { status: 400, message: 'Payment verification failed. Invalid signature.' } };
  }

  // Only talk to Razorpay when there is something left to apply (replays of a finished payment are cheap)
  const needsWork = payment.status === 'pending' || payment.effectState === 'claimed';
  if (needsWork) {
    const problem = await assertCapturedWithRazorpay(payment, razorpayPaymentId, razorpayOrderId);
    if (problem) return { error: problem };
  }

  return fulfil(payment, { razorpayPaymentId, razorpaySignature });
};

/** Razorpay webhook event handler (signature already verified by the caller). */
const handleWebhook = async (event) => {
  if (!['payment.captured', 'order.paid'].includes(event && event.event)) return { ignored: true };

  const entity = event.payload && event.payload.payment && event.payload.payment.entity;
  if (!entity || !entity.order_id || !entity.id) return { ignored: true };

  const payment = await Payment.findOne({ razorpayOrderId: entity.order_id });
  if (!payment) return { ignored: true };
  if (entity.amount !== toPaise(payment.amount) || entity.currency !== CURRENCY) {
    logger.error('Webhook amount/currency mismatch', { orderId: entity.order_id });
    return { ignored: true };
  }
  if (entity.status && entity.status !== 'captured') return { ignored: true };

  const outcome = await fulfil(payment, { razorpayPaymentId: entity.id });
  if (outcome.error) {
    logger.warn('Webhook payment not fulfilled', { orderId: entity.order_id, error: outcome.error.message });
    return { ignored: true };
  }
  return { ignored: false, alreadyProcessed: outcome.alreadyProcessed };
};

// ---------------------------------------------------------------------------------------------
// Refunds (admin)
// ---------------------------------------------------------------------------------------------

/**
 * Refund a captured payment that was flagged refundRequired. Idempotent:
 *   - an atomic claim (refundStatus -> 'processing') blocks concurrent / repeated clicks
 *   - a retry after an ambiguous failure first asks Razorpay whether the money already went back
 * Returns { error } or { payment, refundId, alreadyRefunded }.
 */
const refundPayment = async (paymentId, { adminId, note } = {}) => {
  const existing = await Payment.findById(paymentId);
  if (!existing) return { error: { status: 404, message: 'Payment not found' } };
  if (existing.refundStatus === 'refunded') {
    return { payment: existing, refundId: existing.refundId, alreadyRefunded: true };
  }
  if (existing.status !== 'success' || !existing.refundRequired) {
    return { error: { status: 400, message: 'Payment is not flagged for refund' } };
  }
  if (!existing.razorpayPaymentId || existing.razorpayPaymentId.startsWith('free_') || !(existing.amount > 0)) {
    return { error: { status: 400, message: 'This payment has no gateway charge to refund' } };
  }

  const claimed = await Payment.findOneAndUpdate(
    { _id: existing._id, refundRequired: true, refundStatus: { $nin: ['processing', 'refunded'] } },
    { $set: { refundStatus: 'processing', refundedBy: adminId, refundNote: note || undefined }, $unset: { refundError: '' } },
    { new: true }
  );
  if (!claimed) return { error: { status: 409, message: 'A refund for this payment is already being processed' } };

  const finish = async (refund) => {
    const updated = await Payment.findOneAndUpdate(
      { _id: claimed._id },
      {
        $set: {
          refundStatus: 'refunded',
          refundRequired: false,
          refundId: refund ? refund.id : undefined,
          refundedAt: new Date()
        }
      },
      { new: true }
    );
    // Reflect the refund on the booking the money was taken for (only if it still points at this payment)
    if (claimed.type === 'booking' && claimed.bookingId) {
      await Booking.updateOne(
        { _id: claimed.bookingId, paymentId: claimed.razorpayPaymentId },
        { $set: { paymentStatus: 'refunded', visitingPaidAmount: 0, updatedAt: new Date() } }
      );
    }
    await createNotification({
      userId: claimed.userId,
      title: 'Refund initiated',
      message: `Your payment of Rs ${claimed.amount} is being refunded. It can take 5-7 working days to reach your account.`,
      category: 'payment',
      type: 'success',
      metadata: { kind: 'refunded', paymentId: claimed._id }
    });
    return { payment: updated, refundId: refund ? refund.id : undefined };
  };

  try {
    // Ambiguous earlier attempt? Do not refund twice.
    if (existing.refundStatus === 'failed') {
      const remote = await razorpay.payments.fetch(claimed.razorpayPaymentId);
      if (Number(remote.amount_refunded || 0) >= toPaise(claimed.amount)) {
        return { ...(await finish(null)), alreadyRefunded: true };
      }
    }
    const refund = await razorpay.payments.refund(claimed.razorpayPaymentId, {
      amount: toPaise(claimed.amount),
      speed: 'normal',
      notes: { paymentId: String(claimed._id), reason: String(claimed.refundReason || '').slice(0, 200) },
      receipt: `rf_${String(claimed._id).slice(-12)}`
    });
    return await finish(refund);
  } catch (err) {
    const description = (err && err.error && err.error.description) || err.message;
    logger.error('Razorpay refund failed', { paymentId: String(claimed._id), error: description });
    await Payment.updateOne(
      { _id: claimed._id },
      { $set: { refundStatus: 'failed', refundError: String(description).slice(0, 300) } }
    );
    return { error: { status: 502, message: `Refund failed: ${description}` } };
  }
};

module.exports = { PLANS, createOrder, fulfil, verifyAndFulfil, handleWebhook, refundPayment, creditProviderOnce };
