'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api } = h;
const M = (n) => h.mongoose.models[n];

describe('Flow 6: payouts', () => {
  let P, S, admin;
  const prov = () => M('ServiceProvider').findById(P.providerId);
  const setPending = (n) => M('ServiceProvider').updateOne({ _id: P.providerId }, { $set: { pendingEarnings: n } });
  const request = () => api('POST', '/api/wallet/request-payout', { token: P.token });
  const patch = (id, body, token = admin.token) => api('PATCH', `/api/admin/payouts/${id}`, { token, body });

  before(async () => {
    await h.start();
    P = await h.makeProvider({ pendingEarnings: 0 });
    S = await h.makeSeeker();
    admin = await h.makeAdmin();
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors (some expected):', errs.length);
    await h.stop();
  });

  it('request guards: no earnings, no bank details, below minimum', async () => {
    assert.equal((await request()).status, 400);
    await setPending(300);
    assert.equal((await request()).status, 400, 'bank details required');
    const bad = await api('PATCH', '/api/wallet/bank-details', { token: P.token, body: { accountHolder: 'A', accountNumber: 'abc', bankName: 'B', ifscCode: 'x' } });
    assert.equal(bad.status, 400);
    const bank = await api('PATCH', '/api/wallet/bank-details', { token: P.token, body: { accountHolder: 'Pat', accountNumber: '123456789012', bankName: 'HDFC', ifscCode: 'hdfc0001234' } });
    assert.equal(bank.status, 200, bank.text);
    const low = await request();
    assert.equal(low.status, 400);
    assert.match(low.body.message, /Minimum payout/);
    assert.equal((await prov()).pendingEarnings, 300);
    assert.equal((await api('POST', '/api/wallet/request-payout', { token: S.token })).status, 403);
  });

  let p1;
  it('reserves the funds exactly once even with concurrent requests', async () => {
    await setPending(1000);
    const rs = await Promise.all([request(), request(), request()]);
    const ok = rs.filter((r) => r.status === 200);
    assert.equal(ok.length, 1, rs.map((r) => `${r.status}:${r.body && r.body.message}`).join(' | '));
    assert.ok(rs.filter((r) => r.status !== 200).every((r) => [400, 409].includes(r.status)));
    p1 = ok[0].body.data;
    assert.equal(p1.amount, 1000);
    assert.equal((await prov()).pendingEarnings, 0);
    assert.equal(await M('PayoutRequest').countDocuments({ providerId: P.providerId }), 1);
    assert.equal(await M('WalletTransaction').countDocuments({ providerId: P.providerId, type: 'payout' }), 1);
  });

  it('payout request is visible to admin (notification + detail) and to the provider (history)', async () => {
    const adminNotes = await M('Notification').countDocuments({ userId: admin.id, category: 'admin', 'metadata.kind': 'payout_requested' });
    assert.ok(adminNotes >= 1);
    assert.equal(await M('Notification').countDocuments({ userId: P.id, category: 'payment', 'metadata.kind': 'payout_requested' }), 1);
    const d = await api('GET', `/api/admin/payouts/${p1._id}`, { token: admin.token });
    assert.equal(d.status, 200, d.text);
    assert.equal(d.body.data.providerId.bankDetails.bankName, 'HDFC');
    assert.ok(Array.isArray(d.body.data.ledger));
    assert.equal((await api('GET', `/api/admin/payouts/${p1._id}`, { token: P.token })).status, 403);
    const mine = await api('GET', '/api/wallet/payouts', { token: P.token });
    assert.equal(mine.status, 200);
    assert.equal(mine.body.data[0].status, 'pending');
    assert.equal(mine.body.data[0].bankDetails.accountLast4, '9012');
    assert.equal(mine.body.data[0].bankDetails.accountNumber, undefined);
  });

  it('admin lists payouts with summary, filters and pagination; non-admin blocked', async () => {
    const res = await api('GET', '/api/admin/payouts?status=pending&limit=5', { token: admin.token });
    assert.equal(res.status, 200, res.text);
    assert.ok(res.body.data.some((p) => p._id === p1._id));
    assert.equal(res.body.summary.pending.amount, 1000);
    assert.equal(res.body.pagination.limit, 5);
    assert.equal((await api('GET', `/api/admin/payouts?providerId=${P.providerId}`, { token: admin.token })).body.data.length, 1);
    assert.equal((await api('GET', '/api/admin/payouts?providerId=zzz', { token: admin.token })).status, 400);
    assert.equal((await api('GET', '/api/admin/payouts?status=pending&status=failed', { token: admin.token })).status, 200);
    assert.equal((await api('GET', '/api/admin/payouts', { token: P.token })).status, 403);
    assert.equal((await patch(p1._id, { status: 'failed' }, P.token)).status, 403);
    assert.equal((await patch(p1._id, { status: 'bogus' })).status, 400);
  });

  it('failed returns the funds exactly once and is retry-safe', async () => {
    assert.equal((await patch(p1._id, { status: 'processing' })).status, 200);
    const f1 = await patch(p1._id, { status: 'failed', note: 'bank rejected' });
    assert.equal(f1.status, 200, f1.text);
    assert.equal(f1.body.data.fundsReturned, true);
    assert.equal((await prov()).pendingEarnings, 1000);
    const f2 = await patch(p1._id, { status: 'failed' });
    assert.equal(f2.status, 200);
    assert.equal((await prov()).pendingEarnings, 1000, 'no double refund');
    assert.equal(await M('WalletTransaction').countDocuments({ providerId: P.providerId, type: 'payout_reversal' }), 1);
    assert.equal((await patch(p1._id, { status: 'completed' })).status, 409, 'terminal state is final');
    assert.ok((await M('Notification').countDocuments({ userId: P.id, category: 'payment' })) >= 2);
  });

  it('crash between returning the funds and marking the payout is resumed without double credit', async () => {
    const r = await request(); // 1000 again
    assert.equal(r.status, 200, r.text);
    const id = r.body.data._id;
    assert.equal((await prov()).pendingEarnings, 0);
    const PR = M('PayoutRequest');
    const orig = PR.updateOne;
    let blown = false;
    PR.updateOne = function (filter, update, ...rest) {
      if (!blown && update && update.$set && update.$set.fundsReturned) { blown = true; return Promise.reject(new Error('simulated crash')); }
      return orig.call(this, filter, update, ...rest);
    };
    let first;
    try {
      first = await patch(id, { status: 'failed' });
    } finally {
      PR.updateOne = orig;
    }
    assert.equal(first.status, 500);
    assert.equal((await prov()).pendingEarnings, 1000, 'funds were already returned');
    assert.equal((await PR.findById(id)).fundsReturned, false);
    const retry = await patch(id, { status: 'failed' });
    assert.equal(retry.status, 200, retry.text);
    assert.equal((await prov()).pendingEarnings, 1000, 'retry must not credit again');
    assert.equal((await PR.findById(id)).fundsReturned, true);
    h.clearServerErrors();
  });

  it('completed (alias processed) is final and keeps the funds with the platform payout', async () => {
    const r = await request();
    const id = r.body.data._id;
    const done = await patch(id, { status: 'processed', transactionReference: 'UTR123' });
    assert.equal(done.status, 200, done.text);
    assert.equal(done.body.data.status, 'completed');
    assert.equal(done.body.data.transactionReference, 'UTR123');
    assert.ok(done.body.data.payoutDate);
    assert.equal((await patch(id, { status: 'completed' })).status, 200, 'repeat is a no-op');
    assert.equal((await patch(id, { status: 'failed' })).status, 409);
    assert.equal((await prov()).pendingEarnings, 0);
    assert.equal((await patch('c'.repeat(24), { status: 'processing' })).status, 404);
  });
});
