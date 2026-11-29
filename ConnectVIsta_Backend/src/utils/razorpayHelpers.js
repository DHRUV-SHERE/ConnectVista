const crypto = require('crypto');

const safeEqualHex = (a, b) => {
  try {
    const ba = Buffer.from(String(a), 'hex');
    const bb = Buffer.from(String(b), 'hex');
    return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
};

/** Verify the checkout signature: HMAC_SHA256(orderId|paymentId, key_secret) */
const verifyCheckoutSignature = (orderId, paymentId, signature) => {
  if (!orderId || !paymentId || !signature || !process.env.RAZORPAY_KEY_SECRET) return false;
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return safeEqualHex(expected, signature);
};

/** Verify webhook signature against the raw request body. */
const verifyWebhookSignature = (rawBody, signature) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !rawBody || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
};

const toPaise = (rupees) => Math.round(Number(rupees) * 100);

module.exports = { verifyCheckoutSignature, verifyWebhookSignature, toPaise };
