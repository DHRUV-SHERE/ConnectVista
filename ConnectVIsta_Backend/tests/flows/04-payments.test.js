'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api, day, pay, rpState } = h;
const M = (n) => h.mongoose.models[n];

describe('Flow 4: payments (stubbed Razorpay, real HMAC)', () => {
  let P, S1, S2, admin, dayN = 30;
  const mkBooking = async (seeker = S1) => {
    const res = await api('POST', '/api/bookings', { token: seeker.token, body: { providerId: P.providerId, bookingDate: day(dayN++), bookingTime: '10:00' } });
    assert.equal(res.status, 201, res.text);
    return res.body.data;
  };
  const order = async (b, seeker = S1) => {
    const res = await api('POST', `/api/bookings/${b._id}/create-payment-order`, { token: seeker.token });
    assert.equal(res.status, 200, res.text);
    return res.body.data;
  };
  const verify = (b, body, seeker = S1) => api('POST', `/api/bookings/${b._id}/verify-payment`, { token: seeker.token, body });

  before(async () => {
    await h.start();
    P = await h.makeProvider();
    S1 = await h.makeSeeker();
    S2 = await h.makeSeeker();
    admin = await h.makeAdmin();
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors (some expected):', errs.length);
    await h.stop();
  });

  describe('booking visiting charge', () => {
    let b, o, body;
    it('creates an order for the server-side amount and reuses an open order', async () => {
      b = await mkBooking();
      o = await order(b);
      assert.equal(o.amount, 204);
      assert.equal(rpState.orders.get(o.orderId).amount, 20400);
      assert.equal((await order(b)).orderId, o.orderId, 'open order reused');
      const other = await api('POST', `/api/bookings/${b._id}/create-payment-order`, { token: S2.token });
      assert.equal(other.status, 403);
    });

    it('rejects bad signature / foreign order / uncaptured / mismatching amount / gateway outage', async () => {
      body = pay(o.orderId);
      assert.equal((await verify(b, { ...body, razorpaySignature: 'a'.repeat(64) })).status, 400);
      assert.equal((await verify(b, { ...body, razorpayOrderId: 'order_unknown', razorpaySignature: h.checkoutSig('order_unknown', body.razorpayPaymentId) })).status, 404);
      const auth = pay(o.orderId, { status: 'authorized' });
      assert.equal((await verify(b, auth)).status, 409);
      const wrongAmount = pay(o.orderId, { amountPaise: 100 });
      assert.equal((await verify(b, wrongAmount)).status, 400);
      rpState.fetchFail = 1;
      assert.equal((await verify(b, body)).status, 502);
      assert.equal((await M('Booking').findById(b._id)).paymentStatus, 'pending');
    });

    it('verifies once, replay is idempotent', async () => {
      const ok = await verify(b, body);
      assert.equal(ok.status, 200, ok.text);
      assert.equal(ok.body.data.paymentStatus, 'visiting-paid');
      const doc = await M('Booking').findById(b._id);
      assert.equal(doc.paymentStatus, 'visiting-paid');
      assert.equal(doc.visitingPaidAmount, 200);
      const replay = await verify(b, body);
      assert.equal(replay.status, 200, replay.text);
      assert.equal(await M('Payment').countDocuments({ bookingId: b._id, status: 'success' }), 1);
      assert.equal((await M('Payment').findOne({ razorpayOrderId: o.orderId })).effectState, 'applied');
      // a second payment for the same (already paid) order id with another payment id is refused
      const dup = pay(o.orderId);
      assert.equal((await verify(b, dup)).status, 409);
      assert.equal((await api('POST', `/api/bookings/${b._id}/create-payment-order`, { token: S1.token })).status, 400);
    });

    it('webhook: bad signature rejected, mismatching amount ignored', async () => {
      const bad = await h.webhook(o.orderId, body.razorpayPaymentId, { secret: 'wrong' });
      assert.equal(bad.status, 400);
      const b2 = await mkBooking();
      const o2 = await order(b2);
      const p2 = pay(o2.orderId);
      const mismatch = await h.webhook(o2.orderId, p2.razorpayPaymentId, { amountPaise: 1 });
      assert.equal(mismatch.status, 200);
      assert.equal(mismatch.body.ignored, true);
      assert.equal((await M('Booking').findById(b2._id)).paymentStatus, 'pending');
    });

    it('verify and webhook racing: effect applied once', async () => {
      const b3 = await mkBooking();
      const o3 = await order(b3);
      const p3 = pay(o3.orderId);
      const [v, w] = await Promise.all([verify(b3, p3), h.webhook(o3.orderId, p3.razorpayPaymentId)]);
      assert.equal(v.status, 200, v.text);
      assert.equal(w.status, 200, w.text);
      const doc = await M('Booking').findById(b3._id);
      assert.equal(doc.paymentStatus, 'visiting-paid');
      assert.equal(doc.visitingPaidAmount, 200);
      assert.equal(await M('Payment').countDocuments({ bookingId: b3._id, status: 'success' }), 1);
    });

    it('paying a booking that was cancelled meanwhile -> 409 refundRequired', async () => {
      const b4 = await mkBooking();
      const o4 = await order(b4);
      const p4 = pay(o4.orderId);
      assert.equal((await api('PATCH', `/api/bookings/${b4._id}/cancel`, { token: S1.token, body: {} })).status, 200);
      const res = await verify(b4, p4);
      assert.equal(res.status, 409, res.text);
      assert.equal(res.body.data.refundRequired, true);
      assert.equal((await M('Booking').findById(b4._id)).paymentStatus, 'pending');
      assert.equal((await M('Payment').findOne({ razorpayOrderId: o4.orderId })).refundRequired, true);
    });
  });

  describe('cancel after paid -> refund via admin', () => {
    let b, pmt;
    it('cancelling a paid booking flags the payment', async () => {
      b = await mkBooking();
      const o = await order(b);
      assert.equal((await verify(b, pay(o.orderId))).status, 200);
      assert.equal((await api('PATCH', `/api/bookings/${b._id}/cancel`, { token: S1.token, body: { reason: 'x' } })).status, 200);
      pmt = await M('Payment').findOne({ bookingId: b._id });
      assert.equal(pmt.refundRequired, true);
    });

    it('admin lists it; non-admin is blocked', async () => {
      const res = await api('GET', '/api/admin/payments/refund-required', { token: admin.token });
      assert.equal(res.status, 200);
      assert.ok(res.body.data.some((p) => p._id === pmt._id.toString()));
      assert.equal(res.body.data.find((p) => p._id === pmt._id.toString()).razorpaySignature, undefined);
      assert.equal((await api('GET', '/api/admin/payments/refund-required', { token: S1.token })).status, 403);
      assert.equal((await api('POST', `/api/admin/payments/${pmt._id}/refund`, { token: P.token, body: {} })).status, 403);
    });

    it('refund: failure is retryable, success is idempotent', async () => {
      rpState.refundFail = 1;
      const fail = await api('POST', `/api/admin/payments/${pmt._id}/refund`, { token: admin.token, body: {} });
      assert.equal(fail.status, 502, fail.text);
      assert.equal((await M('Payment').findById(pmt._id)).refundStatus, 'failed');
      const ok = await api('POST', `/api/admin/payments/${pmt._id}/refund`, { token: admin.token, body: { note: 'ok' } });
      assert.equal(ok.status, 200, ok.text);
      assert.equal(ok.body.data.alreadyRefunded, false);
      const refundsAfterFirst = rpState.refunds.length;
      const again = await api('POST', `/api/admin/payments/${pmt._id}/refund`, { token: admin.token, body: {} });
      assert.equal(again.status, 200);
      assert.equal(again.body.data.alreadyRefunded, true);
      assert.equal(rpState.refunds.length, refundsAfterFirst, 'no second gateway refund');
      const fresh = await M('Payment').findById(pmt._id);
      assert.equal(fresh.refundStatus, 'refunded');
      assert.equal(fresh.refundRequired, false);
      const bk = await M('Booking').findById(b._id);
      assert.equal(bk.paymentStatus, 'refunded');
      assert.equal(bk.visitingPaidAmount, 0);
    });

    it('concurrent refund clicks hit the gateway once; unflagged payment -> 400', async () => {
      const b2 = await mkBooking();
      const o2 = await order(b2);
      await verify(b2, pay(o2.orderId));
      await api('PATCH', `/api/bookings/${b2._id}/cancel`, { token: S1.token, body: {} });
      const p2 = await M('Payment').findOne({ bookingId: b2._id });
      const before = rpState.refunds.length;
      const rs = await Promise.all([1, 2, 3].map(() => api('POST', `/api/admin/payments/${p2._id}/refund`, { token: admin.token, body: {} })));
      assert.equal(rpState.refunds.length - before, 1, rs.map((r) => r.status).join(','));
      assert.ok(rs.every((r) => [200, 409].includes(r.status)), rs.map((r) => r.status).join(','));
      const b3 = await mkBooking();
      const o3 = await order(b3);
      await verify(b3, pay(o3.orderId));
      const p3 = await M('Payment').findOne({ bookingId: b3._id });
      assert.equal((await api('POST', `/api/admin/payments/${p3._id}/refund`, { token: admin.token, body: {} })).status, 400);
    });
  });

  describe('wallet top-up', () => {
    const topup = async (amount) => {
      const res = await api('POST', '/api/wallet/create-topup-order', { token: P.token, body: { amount } });
      assert.equal(res.status, 200, res.text);
      return res.body.data;
    };
    const walletBalance = async () => (await M('ServiceProvider').findById(P.providerId)).walletBalance;

    it('top-up credits once; replay is idempotent; webhook + verify race credits once', async () => {
      assert.equal((await api('POST', '/api/wallet/create-topup-order', { token: P.token, body: { amount: 0 } })).status, 400);
      const o = await topup(500);
      const body = pay(o.orderId);
      const [v, w] = await Promise.all([
        api('POST', '/api/wallet/topup', { token: P.token, body }),
        h.webhook(o.orderId, body.razorpayPaymentId)
      ]);
      assert.equal(v.status, 200, v.text);
      assert.equal(w.status, 200, w.text);
      assert.equal(await walletBalance(), 500);
      const replay = await api('POST', '/api/wallet/topup', { token: P.token, body });
      assert.equal(replay.status, 200, replay.text);
      assert.equal(await walletBalance(), 500);
      assert.equal(await M('WalletTransaction').countDocuments({ providerId: P.providerId, type: 'topup' }), 1);
    });

    it('effect failure then retry credits exactly once', async () => {
      const o = await topup(300);
      const body = pay(o.orderId);
      const WT = M('WalletTransaction');
      const orig = WT.updateOne;
      let failed = 0;
      WT.updateOne = function (...a) { if (!failed++) return Promise.reject(new Error('simulated effect failure')); return orig.apply(this, a); };
      let first;
      try {
        first = await api('POST', '/api/wallet/topup', { token: P.token, body });
      } finally {
        WT.updateOne = orig;
      }
      assert.equal(first.status, 500);
      const pmt = await M('Payment').findOne({ razorpayOrderId: o.orderId });
      assert.equal(pmt.status, 'success');
      assert.equal(pmt.effectState, 'claimed', 'must stay claimed so a retry re-runs the effect');
      const retry = await api('POST', '/api/wallet/topup', { token: P.token, body });
      assert.equal(retry.status, 200, retry.text);
      assert.equal(await walletBalance(), 800);
      assert.equal((await M('Payment').findById(pmt._id)).effectState, 'applied');
      assert.equal(await WT.countDocuments({ providerId: P.providerId, type: 'topup', paymentId: pmt._id }), 1);
      const third = await api('POST', '/api/wallet/topup', { token: P.token, body });
      assert.equal(third.status, 200);
      assert.equal(await walletBalance(), 800);
      h.clearServerErrors();
    });
  });

  describe('subscriptions', () => {
    const buy = async (plan, duration, tamper = {}) => {
      const o = await api('POST', '/api/subscriptions/create-order', { token: P.token, body: { plan, duration } });
      assert.equal(o.status, 200, o.text);
      const body = pay(o.body.data.orderId);
      const res = await api('POST', '/api/subscriptions/subscribe', { token: P.token, body: { ...body, ...tamper } });
      return { o: o.body.data, res };
    };

    it('server-side price; tampered client plan/duration/amount is ignored', async () => {
      assert.equal((await api('POST', '/api/subscriptions/create-order', { token: P.token, body: { plan: 'Gold', duration: 'monthly' } })).status, 400);
      const { o, res } = await buy('Basic', 'monthly', { plan: 'Enterprise', duration: 'yearly', amount: 1 });
      assert.equal(o.amount, 499);
      assert.equal(res.status, 200, res.text);
      assert.equal(res.body.data.plan, 'Basic');
      assert.equal(res.body.data.duration, 'monthly');
      assert.equal(res.body.data.amount, 499);
      const prov = await M('ServiceProvider').findById(P.providerId);
      assert.equal(prov.currentPlan, 'Basic');
    });

    it('replaying the subscribe call does not create a second subscription', async () => {
      assert.equal(await M('Subscription').countDocuments({ providerId: P.providerId }), 1);
      const last = await M('Payment').findOne({ type: 'subscription', userId: P.id });
      const replay = await api('POST', '/api/subscriptions/subscribe', {
        token: P.token,
        body: { razorpayOrderId: last.razorpayOrderId, razorpayPaymentId: last.razorpayPaymentId, razorpaySignature: h.checkoutSig(last.razorpayOrderId, last.razorpayPaymentId) }
      });
      assert.equal(replay.status, 200, replay.text);
      assert.equal(await M('Subscription').countDocuments({ providerId: P.providerId }), 1);
    });

    it('early renewal extends from the current endDate', async () => {
      const current = await M('Subscription').findOne({ providerId: P.providerId, status: 'active' });
      const { res } = await buy('Professional', 'monthly');
      assert.equal(res.status, 200, res.text);
      const expected = new Date(current.endDate);
      expected.setMonth(expected.getMonth() + 1);
      assert.equal(new Date(res.body.data.endDate).getTime(), expected.getTime());
      assert.equal((await M('Subscription').findById(current._id)).status, 'cancelled');
      const mine = await api('GET', '/api/subscriptions/my-subscription', { token: P.token });
      assert.equal(mine.body.data.plan, 'Professional');
      const all = await api('GET', '/api/subscriptions/all', { token: admin.token });
      assert.equal(all.status, 200);
      assert.equal(all.body.totalRevenue, 499 + 999);
    });
  });
});
