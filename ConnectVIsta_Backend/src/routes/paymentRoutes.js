const express = require('express');
const router = express.Router();
const logger = require('../utils/logger');
const paymentService = require('../services/paymentService');
const { verifyWebhookSignature } = require('../utils/razorpayHelpers');

/**
 * @route   POST /api/payments/webhook
 * @desc    Razorpay webhook (payment.captured / order.paid). Signature is verified over the RAW body.
 *          Configure in Razorpay Dashboard -> Webhooks with the secret in RAZORPAY_WEBHOOK_SECRET.
 * @access  Public (HMAC protected)
 */
router.post('/webhook', async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    return res.status(503).json({ success: false, message: 'Webhook not configured' });
  }
  if (!req.rawBody || !verifyWebhookSignature(req.rawBody, signature)) {
    return res.status(400).json({ success: false, message: 'Invalid signature' });
  }

  try {
    const result = await paymentService.handleWebhook(req.body);
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    logger.error('Razorpay webhook processing failed', { error: error.message });
    // 500 makes Razorpay retry later
    return res.status(500).json({ success: false, message: 'Webhook processing failed' });
  }
});

module.exports = router;
