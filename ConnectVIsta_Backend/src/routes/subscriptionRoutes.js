const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const subscriptionController = require('../controllers/subscriptionController');
const { validate, schemas } = require('../middleware/validate');
const { paymentLimiter } = require('../middleware/security');

// Step 1: Create Razorpay order
router.post('/create-order', paymentLimiter, auth(['provider']), validate(schemas.subscriptionOrder), subscriptionController.createSubscriptionOrder);

// Step 2: Verify payment and activate subscription
router.post('/subscribe', paymentLimiter, auth(['provider']), validate(schemas.subscriptionVerify), subscriptionController.createSubscription);

router.get('/my-subscription', auth(['provider']), subscriptionController.getProviderSubscription);
router.post('/cancel', auth(['provider']), subscriptionController.cancelSubscription);
router.get('/all', auth(['admin']), subscriptionController.getAllSubscriptions);

// Manual trigger for the expiry cron job - admin only (was previously public)
router.get('/test-cron', auth(['admin']), async (req, res, next) => {
  try {
    const cronModule = require('../services/subscriptionCron');
    await cronModule.checkExpiringSubscriptions();
    res.json({ success: true, message: 'Subscription cron job executed manually. Check server logs.' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
