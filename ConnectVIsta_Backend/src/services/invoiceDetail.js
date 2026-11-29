/**
 * Builds the full, audience-aware detail view of one invoice (charge breakdown, payments, timeline).
 * Used by GET /api/invoices/:id (seeker / provider) and GET /api/admin/invoices/:id (admin).
 */
const Invoice = require('../models/Invoice');
const Booking = require('../models/Booking');
const Payment = require('../models/Payment');

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

const PAYMENT_PUBLIC = 'type amount method status currency createdAt effectAppliedAt refundRequired refundReason refundStatus refundedAt cardLast4 cardType';
const PAYMENT_ADMIN = `${PAYMENT_PUBLIC} razorpayOrderId razorpayPaymentId refundId refundNote refundError userId`;

const bookingPopulate = [
  { path: 'serviceId', select: 'name' },
  { path: 'seekerId', select: 'name' },
  { path: 'providerId', select: 'name businessName' }
];

/**
 * @param {string} invoiceId
 * @param {{ seekerId?: ObjectId, providerId?: ObjectId }} scope  ownership filter (omit for admin)
 * @param {'seeker'|'provider'|'admin'} audience
 * @param {string} [userId]  requesting user id (seeker audience: only their own payments are shown)
 * @returns {Promise<object|null>} null when not found / not owned
 */
async function buildInvoiceDetail(invoiceId, scope, audience, userId) {
  const filter = { _id: invoiceId, ...scope };
  const invoice = await Invoice.findOne(filter)
    .populate('providerId', 'name businessName email phone')
    .populate('seekerId', 'name email phone')
    .lean();
  if (!invoice) return null;

  const booking = await Booking.findById(invoice.bookingId)
    .select('serviceId seekerId providerId bookingDate bookingTime status paymentStatus paymentMethod basePrice visitingCharge extraCharge visitingPaidAmount platformFee totalPrice createdAt completedAt serviceAddress priority')
    .populate(bookingPopulate)
    .lean();

  const paymentFilter = { $or: [{ invoiceId: invoice._id }, { bookingId: invoice.bookingId }] };
  if (audience === 'seeker') {
    // A seeker only ever sees payments they made themselves
    paymentFilter.userId = userId;
  }
  const payments = await Payment.find(paymentFilter)
    .select(audience === 'admin' ? PAYMENT_ADMIN : PAYMENT_PUBLIC)
    .sort({ createdAt: 1 })
    .lean();

  const visitingPaid = round2(Math.min(invoice.visitingPaidAmount || 0, invoice.grandTotal || 0));
  const itemsTotal = round2((invoice.items || []).reduce((s, i) => s + (i.amount || 0), 0));
  const payable = invoice.paymentStatus === 'paid' ? 0 : round2(Math.max((invoice.grandTotal || 0) - visitingPaid, 0));
  const amountDue = invoice.amountDue != null ? invoice.amountDue : round2(Math.max((invoice.grandTotal || 0) - visitingPaid, 0));

  const breakdown = {
    items: invoice.items || [],
    serviceCharge: itemsTotal,
    visitingCharge: invoice.visitingCharge || 0,
    visitingPaid,
    // The booking's urgent-priority surcharge is informational: only invoice items are billed
    extraCharge: booking?.extraCharge || 0,
    discount: 0,
    subTotal: invoice.subTotal,
    grandTotal: invoice.grandTotal,
    amountDue,
    payable
  };
  if (audience !== 'seeker') {
    breakdown.platformFee = invoice.platformFee;
    breakdown.netEarnings = invoice.netEarnings;
  }

  const timeline = [];
  if (booking?.createdAt) timeline.push({ at: booking.createdAt, label: 'Booking requested' });
  payments.forEach((p) => {
    if (p.status !== 'success') return;
    const at = p.effectAppliedAt || p.createdAt;
    if (p.type === 'booking') timeline.push({ at, label: `Visiting charge paid online (INR ${p.amount})` });
    if (p.type === 'invoice') timeline.push({ at, label: `Invoice paid online (INR ${p.amount})` });
    if (p.refundRequired && p.refundStatus !== 'refunded') timeline.push({ at, label: 'Duplicate payment flagged for refund' });
    if (p.refundStatus === 'refunded') timeline.push({ at: p.refundedAt || at, label: `Payment of INR ${p.amount} refunded` });
  });
  timeline.push({ at: invoice.createdAt, label: `Invoice ${invoice.invoiceNumber} generated (${invoice.paymentMethod})` });
  if (invoice.paymentMethod === 'cash' && invoice.paymentStatus === 'paid') {
    timeline.push({ at: invoice.createdAt, label: 'Marked as paid in cash' });
  }
  timeline.sort((a, b) => new Date(a.at) - new Date(b.at));

  const base = {
    ...invoice,
    breakdown,
    booking: booking && {
      _id: booking._id,
      serviceName: booking.serviceId?.name,
      bookingDate: booking.bookingDate,
      bookingTime: booking.bookingTime,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      serviceAddress: booking.serviceAddress,
      priority: booking.priority
    },
    payments,
    refund: {
      required: payments.some((p) => p.refundRequired),
      status: payments.find((p) => p.refundStatus)?.refundStatus || null
    },
    timeline
  };
  if (audience === 'seeker') {
    delete base.platformFee;
    delete base.netEarnings;
  }
  return base;
}

module.exports = { buildInvoiceDetail };
