import { invoiceAPI } from './invoiceAPI';
import { openRazorpayCheckout } from './razorpayService';

/**
 * Full seeker payment flow for one online invoice.
 * Resolves { status: 'paid' | 'settled' | 'cancelled' }; throws Error(message) on failure.
 *  - 'settled': nothing was left to pay, server settled the invoice without checkout
 *  - 'cancelled': user closed the checkout window
 */
export async function payInvoice(invoice, user = {}) {
  const orderRes = await invoiceAPI.createPaymentOrder(invoice._id);
  if (!orderRes?.success) throw new Error(orderRes?.message || 'Could not start payment');
  const order = orderRes.data;
  if (order.paid) return { status: 'settled' };

  let payment;
  try {
    payment = await openRazorpayCheckout({
      orderId: order.orderId,
      amount: order.amount,
      description: `Invoice ${order.invoiceNumber || invoice.invoiceNumber}`,
      prefillName: user.name,
      prefillEmail: user.email,
      prefillContact: user.phone,
    });
  } catch (e) {
    if (/cancelled/i.test(e.message)) return { status: 'cancelled' };
    throw e;
  }

  const res = await invoiceAPI.verifyPayment(invoice._id, {
    razorpayOrderId: payment.razorpay_order_id,
    razorpayPaymentId: payment.razorpay_payment_id,
    razorpaySignature: payment.razorpay_signature,
  });
  if (!res?.success) throw new Error(res?.message || 'Payment verification failed');
  return { status: 'paid' };
}
