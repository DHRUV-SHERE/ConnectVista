'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api, day, pay } = h;
const M = (n) => h.mongoose.models[n];

describe('Flow 5: invoices', () => {
  let P, P2, S, S2, dayN = 40;

  const mkBooking = async ({ accept = true, paidVisiting = false } = {}) => {
    const res = await api('POST', '/api/bookings', { token: S.token, body: { providerId: P.providerId, bookingDate: day(dayN++), bookingTime: '10:00' } });
    assert.equal(res.status, 201, res.text);
    const b = res.body.data;
    if (paidVisiting) {
      const o = await api('POST', `/api/bookings/${b._id}/create-payment-order`, { token: S.token });
      const v = await api('POST', `/api/bookings/${b._id}/verify-payment`, { token: S.token, body: pay(o.body.data.orderId) });
      assert.equal(v.status, 200, v.text);
    }
    if (accept) assert.equal((await api('PATCH', `/api/bookings/${b._id}/accept`, { token: P.token })).status, 200);
    return b;
  };
  const gen = (b, method, items, token = P.token) =>
    api('POST', '/api/invoices/generate', { token, body: { bookingId: b._id, paymentMethod: method, items } });
  const provider = () => M('ServiceProvider').findById(P.providerId).select('+appliedPaymentIds');
  const payOrder = (inv, seeker = S) => api('POST', `/api/invoices/${inv._id}/pay/order`, { token: seeker.token });
  const payVerify = (inv, body, seeker = S) => api('POST', `/api/invoices/${inv._id}/pay/verify`, { token: seeker.token, body });

  before(async () => {
    await h.start();
    P = await h.makeProvider({ walletBalance: 1000 });
    P2 = await h.makeProvider({ walletBalance: 50 });
    S = await h.makeSeeker();
    S2 = await h.makeSeeker();
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors:', errs.slice(0, 5));
    await h.stop();
  });

  describe('cash invoice', () => {
    it('validation / ownership / state checks', async () => {
      const pending = await mkBooking({ accept: false });
      assert.equal((await gen(pending, 'cash', [{ description: 'work', amount: 100 }])).status, 400);
      const acc = await mkBooking();
      assert.equal((await gen(acc, 'cash', [{ description: 'work', amount: 100 }], P2.token)).status, 403);
      assert.equal((await gen(acc, 'cash', [])).status, 400);
      assert.equal((await gen(acc, 'cash', [{ description: 'x', amount: -5 }])).status, 400);
      const poor = await api('POST', '/api/bookings', { token: S.token, body: { providerId: P2.providerId, bookingDate: day(60), bookingTime: '10:00' } });
      await api('PATCH', `/api/bookings/${poor.body.data._id}/accept`, { token: P2.token });
      const low = await gen(poor.body.data, 'cash', [{ description: 'x', amount: 100 }], P2.token);
      assert.equal(low.status, 400);
      assert.equal((await M('ServiceProvider').findById(P2.providerId)).walletBalance, 50);
    });

    it('deducts the platform fee once and finalises the booking', async () => {
      const b = await mkBooking();
      const res = await gen(b, 'cash', [{ description: 'repair', amount: 800 }]);
      assert.equal(res.status, 201, res.text);
      const inv = res.body.data;
      assert.equal(inv.grandTotal, 1000);
      assert.equal(inv.platformFee, 100);
      assert.equal(inv.netEarnings, 900);
      assert.equal(inv.paymentStatus, 'paid');
      assert.equal(inv.visitingPaidAmount, 0);
      assert.equal(inv.amountDue, 1000);
      const p = await provider();
      assert.equal(p.walletBalance, 900);
      assert.equal(p.totalJobsCompleted, 1);
      const bk = await M('Booking').findById(b._id);
      assert.equal(bk.status, 'completed');
      assert.equal(bk.paymentStatus, 'fully-paid');
      assert.equal(await M('WalletTransaction').countDocuments({ providerId: P.providerId, type: 'commission_deduction' }), 1);
      assert.equal((await gen(b, 'cash', [{ description: 'again', amount: 1 }])).status, 409);
      assert.equal((await provider()).walletBalance, 900);
    });

    it('concurrent duplicates: one 201, the rest 409, wallet charged once', async () => {
      const b = await mkBooking();
      const before = (await provider()).walletBalance;
      const rs = await Promise.all([1, 2, 3].map(() => gen(b, 'cash', [{ description: 'repair', amount: 800 }])));
      const st = rs.map((r) => r.status).sort();
      assert.deepEqual(st, [201, 409, 409], JSON.stringify(rs.map((r) => r.text)));
      assert.equal((await provider()).walletBalance, before - 100);
      assert.equal(await M('Invoice').countDocuments({ bookingId: b._id }), 1);
      assert.equal(await M('WalletTransaction').countDocuments({ bookingId: b._id, type: 'commission_deduction' }), 1);
    });

    it('cash invoice with a visiting charge already paid online credits that amount to the provider', async () => {
      const b = await mkBooking({ paidVisiting: true });
      const before = await provider();
      const res = await gen(b, 'cash', [{ description: 'repair', amount: 800 }]);
      assert.equal(res.status, 201, res.text);
      assert.equal(res.body.data.visitingPaidAmount, 200);
      assert.equal(res.body.data.amountDue, 800);
      const after = await provider();
      assert.equal(after.pendingEarnings - before.pendingEarnings, 200);
      assert.equal(after.walletBalance, before.walletBalance - 100);
      assert.equal((await M('Booking').findById(b._id)).paymentStatus, 'fully-paid');
      assert.equal((await api('POST', `/api/invoices/${res.body.data._id}/pay/order`, { token: S.token })).status, 400, 'cash invoice cannot be paid online');
    });
  });

  describe('online invoice', () => {
    let inv, booking;
    it('payable = grand total minus visiting charge already paid; order reused', async () => {
      booking = await mkBooking({ paidVisiting: true });
      const res = await gen(booking, 'online', [{ description: 'repair', amount: 800 }]);
      assert.equal(res.status, 201, res.text);
      inv = res.body.data;
      assert.equal(inv.paymentStatus, 'pending');
      assert.equal(inv.visitingPaidAmount, 200);
      assert.equal(inv.amountDue, 800);
      assert.equal((await M('Booking').findById(booking._id)).paymentStatus, 'visiting-paid');
      assert.equal((await provider()).pendingEarnings >= 0, true);

      const o = await payOrder(inv);
      assert.equal(o.status, 200, o.text);
      assert.equal(o.body.data.amount, 800);
      assert.equal(h.rpState.orders.get(o.body.data.orderId).amount, 80000);
      assert.equal((await payOrder(inv)).body.data.orderId, o.body.data.orderId);
      assert.equal((await payOrder(inv, S2)).status, 404);
      inv.orderId = o.body.data.orderId;
    });

    it('verify: bad signature, foreign user, then success credits earnings once', async () => {
      const body = pay(inv.orderId);
      assert.equal((await payVerify(inv, { ...body, razorpaySignature: 'b'.repeat(64) })).status, 400);
      assert.equal((await payVerify(inv, body, S2)).status, 404);
      const before = await provider();
      const ok = await payVerify(inv, body);
      assert.equal(ok.status, 200, ok.text);
      assert.equal(ok.body.data.paymentStatus, 'paid');
      const p = await provider();
      assert.equal(p.pendingEarnings - before.pendingEarnings, 900);
      assert.equal(p.totalEarnings - before.totalEarnings, 1000);
      assert.equal(p.platformEarnings - before.platformEarnings, 100);
      assert.equal(p.totalJobsCompleted - before.totalJobsCompleted, 1);
      assert.equal((await M('Invoice').findById(inv._id)).paymentStatus, 'paid');
      assert.equal((await M('Booking').findById(booking._id)).paymentStatus, 'fully-paid');
      assert.equal(await M('WalletTransaction').countDocuments({ invoiceId: inv._id, type: 'online_earning' }), 1);
      const replay = await payVerify(inv, body);
      assert.equal(replay.status, 200, replay.text);
      assert.equal((await provider()).pendingEarnings, p.pendingEarnings);
      assert.equal((await payOrder(inv)).status, 400, 'paid invoice cannot be re-ordered');
    });

    it('verify racing the webhook credits once', async () => {
      const b = await mkBooking();
      const created = (await gen(b, 'online', [{ description: 'repair', amount: 300 }])).body.data;
      const o = (await payOrder(created)).body.data;
      assert.equal(o.amount, 500);
      const body = pay(o.orderId);
      const before = await provider();
      const [v, w] = await Promise.all([payVerify(created, body), h.webhook(o.orderId, body.razorpayPaymentId)]);
      assert.equal(v.status, 200, v.text);
      assert.equal(w.status, 200, w.text);
      const p = await provider();
      assert.equal(p.pendingEarnings - before.pendingEarnings, 450);
      assert.equal(await M('WalletTransaction').countDocuments({ invoiceId: created._id, type: 'online_earning' }), 1);
    });

    it('a second payment for an already-settled invoice is flagged for refund', async () => {
      const b = await mkBooking();
      const created = (await gen(b, 'online', [{ description: 'repair', amount: 300 }])).body.data;
      const o1 = (await payOrder(created)).body.data;
      // force a second open order by aging the first one
      await M('Payment').updateOne({ razorpayOrderId: o1.orderId }, { $set: { createdAt: new Date(Date.now() - 3600e3) } });
      const o2 = (await payOrder(created)).body.data;
      assert.notEqual(o2.orderId, o1.orderId);
      assert.equal((await payVerify(created, pay(o1.orderId))).status, 200);
      const second = await payVerify(created, pay(o2.orderId));
      assert.equal(second.status, 409, second.text);
      assert.equal(second.body.data.refundRequired, true);
      assert.equal((await M('Payment').findOne({ razorpayOrderId: o2.orderId })).refundRequired, true);
    });

    it('nothing left to pay (payable 0) settles without Razorpay', async () => {
      const b = await mkBooking({ paidVisiting: true });
      const created = (await gen(b, 'online', [{ description: 'inspection', amount: 0 }])).body.data;
      assert.equal(created.grandTotal, 200);
      assert.equal(created.amountDue, 0);
      const ordersBefore = h.rpState.orders.size;
      const before = await provider();
      const res = await payOrder(created);
      assert.equal(res.status, 200, res.text);
      assert.deepEqual({ amount: res.body.data.amount, paid: res.body.data.paid }, { amount: 0, paid: true });
      assert.equal(h.rpState.orders.size, ordersBefore);
      assert.equal((await M('Invoice').findById(created._id)).paymentStatus, 'paid');
      assert.equal((await provider()).pendingEarnings - before.pendingEarnings, 180);
      assert.equal((await payOrder(created)).status, 400);
    });

    it('payable below Rs 1 is rounded up to Rs 1', async () => {
      const b = await mkBooking({ paidVisiting: true });
      const created = (await gen(b, 'online', [{ description: 'tiny', amount: 0.5 }])).body.data;
      assert.equal(created.grandTotal, 200.5);
      const res = await payOrder(created);
      assert.equal(res.status, 200, res.text);
      assert.equal(res.body.data.amount, 1);
      assert.equal(h.rpState.orders.get(res.body.data.orderId).amount, 100);
      assert.equal((await payVerify(created, pay(res.body.data.orderId))).status, 200);
      assert.equal((await M('Invoice').findById(created._id)).paymentStatus, 'paid');
    });

    it('online invoice without prior visiting payment charges the full total', async () => {
      const b = await mkBooking();
      const created = (await gen(b, 'online', [{ description: 'repair', amount: 800 }])).body.data;
      assert.equal(created.visitingPaidAmount, 0);
      assert.equal((await payOrder(created)).body.data.amount, 1000);
    });
  });

  it('the old simulated confirm endpoint is gone (410) for providers', async () => {
    const b = await mkBooking();
    const created = (await gen(b, 'online', [{ description: 'repair', amount: 300 }])).body.data;
    const res = await api('POST', `/api/invoices/complete-payment/${created._id}`, { token: P.token });
    assert.equal(res.status, 410);
    assert.equal((await M('Invoice').findById(created._id)).paymentStatus, 'pending');
  });

  it('invoice lists', async () => {
    const mine = await api('GET', '/api/invoices/provider?limit=3', { token: P.token });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.data.length, 3);
    assert.ok(mine.body.pagination.total > 3);
    const theirs = await api('GET', '/api/invoices/seeker', { token: S.token });
    assert.equal(theirs.status, 200);
    assert.ok(theirs.body.data.length > 0);
    assert.equal((await api('GET', '/api/invoices/seeker', { token: S2.token })).body.data.length, 0);
  });
  it('invoice detail: ownership, breakdown and audience-specific fields', async () => {
    const b = await mkBooking({ paidVisiting: true });
    const created = (await gen(b, 'online', [{ description: 'repair', amount: 800 }])).body.data;

    const seeker = await api('GET', `/api/invoices/${created._id}`, { token: S.token });
    assert.equal(seeker.status, 200, seeker.text);
    const d = seeker.body.data;
    assert.equal(d.breakdown.serviceCharge, 800);
    assert.equal(d.breakdown.visitingCharge, 200);
    assert.equal(d.breakdown.visitingPaid, 200);
    assert.equal(d.breakdown.grandTotal, 1000);
    assert.equal(d.breakdown.payable, 800);
    assert.equal(d.breakdown.platformFee, undefined);
    assert.equal(d.platformFee, undefined);
    assert.equal(d.booking._id, b._id);
    assert.ok(d.timeline.length >= 3);
    assert.ok(d.payments.some((p) => p.type === 'booking'));
    assert.equal(d.payments[0].razorpaySignature, undefined);
    assert.equal(d.payments[0].razorpayPaymentId, undefined);

    const prov = await api('GET', `/api/invoices/${created._id}`, { token: P.token });
    assert.equal(prov.status, 200);
    assert.equal(prov.body.data.breakdown.platformFee, created.platformFee);
    assert.equal(prov.body.data.breakdown.netEarnings, created.netEarnings);

    assert.equal((await api('GET', `/api/invoices/${created._id}`, { token: S2.token })).status, 404);
    assert.equal((await api('GET', `/api/invoices/${created._id}`, { token: P2.token })).status, 404);
    assert.equal((await api('GET', '/api/invoices/not-an-id', { token: S.token })).status, 400);
    assert.equal((await api('GET', `/api/invoices/${created._id}`)).status, 401);
  });

  it('admin invoice / payment views', async () => {
    const admin = await h.makeAdmin();
    const list = await api('GET', '/api/admin/invoices?limit=5&method=online', { token: admin.token });
    assert.equal(list.status, 200, list.text);
    assert.ok(list.body.data.length > 0);
    assert.ok(list.body.summary.gross > 0);
    const id = list.body.data[0]._id;
    const one = await api('GET', `/api/admin/invoices/${id}`, { token: admin.token });
    assert.equal(one.status, 200, one.text);
    assert.ok(one.body.data.breakdown.platformFee !== undefined);
    const pays = await api('GET', '/api/admin/payments?status=success&limit=5', { token: admin.token });
    assert.equal(pays.status, 200, pays.text);
    assert.ok(pays.body.data.length > 0);
    assert.equal(pays.body.data[0].razorpaySignature, undefined);
    const p1 = await api('GET', `/api/admin/payments/${pays.body.data[0]._id}`, { token: admin.token });
    assert.equal(p1.status, 200);
    assert.equal((await api('GET', '/api/admin/invoices', { token: S.token })).status, 403);
  });

  it('provider payout history is scoped to the caller', async () => {
    const res = await api('GET', '/api/wallet/payouts', { token: P.token });
    assert.equal(res.status, 200, res.text);
    assert.ok(Array.isArray(res.body.data));
    assert.equal((await api('GET', '/api/wallet/payouts', { token: S.token })).status, 403);
  });
});
