const Razorpay = require('razorpay');

// Created lazily so the API can boot (health checks, docs, non-payment routes)
// even when Razorpay keys are not configured yet.
let instance = null;

const getInstance = () => {
  if (!instance) {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      const err = new Error('Razorpay is not configured');
      err.status = 503;
      throw err;
    }
    instance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });
  }
  return instance;
};

// Keeps the existing `razorpay.orders.create(...)` call style working
module.exports = new Proxy(
  {},
  {
    get: (_target, prop) => getInstance()[prop]
  }
);
