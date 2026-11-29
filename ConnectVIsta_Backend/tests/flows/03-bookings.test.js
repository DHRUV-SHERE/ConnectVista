'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api, day } = h;
const Booking = () => h.mongoose.models.Booking;

describe('Flow 3: bookings', () => {
  let P, P2, S1, S2, S3, others;
  const book = (seeker, provider, date, time, extra = {}) =>
    api('POST', '/api/bookings', { token: seeker.token, body: { providerId: provider.providerId, bookingDate: date, bookingTime: time, ...extra } });

  before(async () => {
    await h.start();
    P = await h.makeProvider();
    P2 = await h.makeProvider();
    [S1, S2, S3] = [await h.makeSeeker(), await h.makeSeeker(), await h.makeSeeker()];
    others = await Promise.all([1, 2, 3, 4, 5].map(() => h.makeSeeker()));
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors:', errs.slice(0, 5));
    await h.stop();
  });

  it('booking slot index (partial unique) exists on the server', async () => {
    const idx = await Booking().collection.indexes();
    const slot = idx.find((i) => i.name === 'uniq_active_provider_slot');
    assert.ok(slot, 'uniq_active_provider_slot missing: ' + idx.map((i) => i.name).join(','));
    assert.equal(slot.unique, true);
    assert.ok(slot.partialFilterExpression);
  });

  let b1;
  it('creates a booking with normalised slot and statusHistory', async () => {
    const res = await book(S1, P, day(5), '9:00', { additionalNote: 'hello' });
    assert.equal(res.status, 201, res.text);
    b1 = res.body.data;
    assert.equal(b1.bookingTime, '09:00');
    assert.equal(b1.slotDate, day(5));
    assert.equal(b1.status, 'pending');
    assert.equal(b1.statusHistory.length, 1);
    assert.equal(b1.statusHistory[0].by, 'seeker');
    assert.equal(b1.visitingCharge, 200);
    assert.equal(b1.totalPrice, 204);
  });

  it('input validation: bad time, past date, unknown / unverified provider', async () => {
    assert.equal((await book(S1, P, day(5), '25:00')).status, 400);
    assert.equal((await book(S1, P, day(-2), '10:00')).status, 400);
    assert.equal((await book(S1, P, 'not-a-date', '10:00')).status, 400);
    const ghost = await api('POST', '/api/bookings', { token: S1.token, body: { providerId: 'a'.repeat(24), bookingDate: day(5), bookingTime: '10:00' } });
    assert.equal(ghost.status, 404);
    const unverified = await h.makeProvider({ verified: false });
    assert.equal((await book(S1, unverified, day(5), '10:00')).status, 400);
    assert.equal((await api('POST', '/api/bookings', { token: P.token, body: { providerId: P2.providerId, bookingDate: day(5), bookingTime: '10:00' } })).status, 403);
  });

  it('the same slot twice is refused however it is written (date-only vs ISO, 9:00 vs 09:00)', async () => {
    const variants = [
      [day(5), '09:00'],
      [day(5), '9:00'],
      [`${day(5)}T03:00:00.000Z`, '09:00'], // 08:30 IST, same Indian calendar day
      [`${day(5)}T10:00:00.000Z`, '9:00']
    ];
    for (const [d, t] of variants) {
      const res = await book(S2, P, d, t);
      assert.ok([400, 409].includes(res.status), `${d} ${t} -> ${res.status} ${res.text}`);
      assert.match(res.body.message, /already booked/i);
    }
    assert.equal(await Booking().countDocuments({ providerId: P.providerId, slotDate: day(5), bookingTime: '09:00' }), 1);
  });

  it('concurrent creates for one slot: exactly one succeeds, the rest get 409/400', async () => {
    const results = await Promise.all(others.map((s, i) => book(s, P, i % 2 ? day(6) : `${day(6)}T05:00:00.000Z`, i % 2 ? '11:00' : '11:00')));
    const statuses = results.map((r) => r.status).sort();
    assert.equal(statuses.filter((s) => s === 201).length, 1, JSON.stringify(statuses));
    assert.ok(statuses.filter((s) => s !== 201).every((s) => s === 409 || s === 400), JSON.stringify(statuses));
    assert.equal(await Booking().countDocuments({ providerId: P.providerId, slotDate: day(6), bookingTime: '11:00' }), 1);
    // the winner must be able to lose the slot only by leaving an active state
    assert.ok(results.filter((r) => r.status === 409).length >= 1, 'at least one request should hit the unique index (409)');
  });

  it('ownership: other seeker / other provider cannot read or modify', async () => {
    assert.equal((await api('GET', `/api/bookings/${b1._id}`, { token: S2.token })).status, 403);
    assert.equal((await api('GET', `/api/bookings/${b1._id}`, { token: P2.token })).status, 403);
    assert.equal((await api('GET', `/api/bookings/${b1._id}`, { token: S1.token })).status, 200);
    assert.equal((await api('GET', `/api/bookings/${b1._id}`, { token: P.token })).status, 200);
    assert.equal((await api('PATCH', `/api/bookings/${b1._id}/accept`, { token: P2.token })).status, 403);
    assert.equal((await api('PATCH', `/api/bookings/${b1._id}/accept`, { token: S1.token })).status, 403);
    assert.equal((await api('PATCH', `/api/bookings/${b1._id}/cancel`, { token: S2.token, body: {} })).status, 403);
    assert.equal((await api('PATCH', `/api/bookings/${b1._id}/reschedule`, { token: S2.token, body: { bookingDate: day(9), bookingTime: '10:00' } })).status, 403);
    assert.equal((await api('PATCH', `/api/bookings/${b1._id}/complete`, { token: P2.token, body: {} })).status, 403);
    assert.equal((await api('GET', `/api/bookings/${'b'.repeat(24)}`, { token: S1.token })).status, 404);
    assert.equal((await api('GET', '/api/bookings/not-an-id', { token: S1.token })).status, 400);
  });

  it('accept -> start -> complete with statusHistory', async () => {
    assert.equal((await api('PATCH', `/api/bookings/${b1._id}/start`, { token: P.token })).status, 400, 'cannot start a pending booking');
    const acc = await api('PATCH', `/api/bookings/${b1._id}/accept`, { token: P.token });
    assert.equal(acc.status, 200, acc.text);
    assert.equal(acc.body.data.status, 'accepted');
    assert.equal((await api('PATCH', `/api/bookings/${b1._id}/accept`, { token: P.token })).status, 400);
    const st = await api('PATCH', `/api/bookings/${b1._id}/start`, { token: P.token });
    assert.equal(st.status, 200, st.text);
    assert.equal(st.body.data.status, 'in-progress');
    const done = await api('PATCH', `/api/bookings/${b1._id}/complete`, { token: P.token, body: { providerNotes: 'fixed' } });
    assert.equal(done.status, 200, done.text);
    assert.deepEqual(done.body.data.statusHistory.map((x) => `${x.status}:${x.by}`), ['pending:seeker', 'accepted:provider', 'in-progress:provider', 'completed:provider']);
    assert.equal((await api('PATCH', `/api/bookings/${b1._id}/cancel`, { token: S1.token, body: {} })).status, 400);
    // slot is free again once completed
    const again = await book(S3, P, day(5), '09:00');
    assert.equal(again.status, 201, again.text);
    await api('PATCH', `/api/bookings/${again.body.data._id}/cancel`, { token: S3.token, body: { reason: 'changed mind' } });
  });

  it('reject frees the slot and records the reason', async () => {
    const b = (await book(S1, P, day(12), '10:00')).body.data;
    const rej = await api('PATCH', `/api/bookings/${b._id}/reject`, { token: P.token, body: { reason: 'busy' } });
    assert.equal(rej.status, 200, rej.text);
    assert.equal(rej.body.data.rejectionReason, 'busy');
    assert.equal((await book(S2, P, day(12), '10:00')).status, 201);
  });

  describe('reschedule', () => {
    let pending, accepted;
    it('pending booking moves immediately and frees the old slot', async () => {
      pending = (await book(S2, P, day(7), '10:00')).body.data;
      const res = await api('PATCH', `/api/bookings/${pending._id}/reschedule`, { token: S2.token, body: { bookingDate: day(8), bookingTime: '10:00', reason: 'busy that day' } });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.body.rescheduleApplied, true);
      assert.equal(res.body.data.slotDate, day(8));
      assert.equal(res.body.data.rescheduleRequest.status, 'accepted');
      assert.ok(res.body.data.statusHistory.length >= 2);
      const free = await book(S3, P, day(7), '10:00');
      assert.equal(free.status, 201, 'old slot must be free');
      await api('PATCH', `/api/bookings/${free.body.data._id}/cancel`, { token: S3.token, body: {} });
    });

    it('same slot / past / taken slot / invalid time are refused', async () => {
      const q = (body) => api('PATCH', `/api/bookings/${pending._id}/reschedule`, { token: S2.token, body });
      assert.equal((await q({ bookingDate: day(8), bookingTime: '10:00' })).status, 400);
      assert.equal((await q({ bookingDate: day(-1), bookingTime: '10:00' })).status, 400);
      assert.equal((await q({ bookingDate: day(12), bookingTime: '10:00' })).status, 400); // taken by S2's second booking
      assert.equal((await q({ bookingDate: day(15), bookingTime: '99:00' })).status, 400);
    });

    it('accepted booking: request is stored, date unchanged; provider accepts', async () => {
      accepted = (await book(S3, P, day(9), '14:00')).body.data;
      await api('PATCH', `/api/bookings/${accepted._id}/accept`, { token: P.token });
      const res = await api('PATCH', `/api/bookings/${accepted._id}/reschedule`, { token: S3.token, body: { bookingDate: day(10), bookingTime: '15:30' } });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.body.rescheduleApplied, false);
      assert.equal(res.body.data.rescheduleRequest.status, 'pending');
      assert.equal(res.body.data.slotDate, day(9));
      assert.equal((await api('PATCH', `/api/bookings/${accepted._id}/reschedule/respond`, { token: S3.token, body: { action: 'accept' } })).status, 403);
      const ok = await api('PATCH', `/api/bookings/${accepted._id}/reschedule/respond`, { token: P.token, body: { action: 'accept', note: 'fine' } });
      assert.equal(ok.status, 200, ok.text);
      assert.equal(ok.body.data.slotDate, day(10));
      assert.equal(ok.body.data.bookingTime, '15:30');
      assert.equal(ok.body.data.rescheduleRequest.status, 'accepted');
      assert.equal((await api('PATCH', `/api/bookings/${accepted._id}/reschedule/respond`, { token: P.token, body: { action: 'accept' } })).status, 400);
    });

    it('provider can reject a request; booking unchanged', async () => {
      await api('PATCH', `/api/bookings/${accepted._id}/reschedule`, { token: S3.token, body: { bookingDate: day(11), bookingTime: '16:00' } });
      const rej = await api('PATCH', `/api/bookings/${accepted._id}/reschedule/respond`, { token: P.token, body: { action: 'reject', note: 'no' } });
      assert.equal(rej.status, 200, rej.text);
      assert.equal(rej.body.data.slotDate, day(10));
      assert.equal(rej.body.data.rescheduleRequest.status, 'rejected');
    });

    it('accepting a request whose slot was taken meanwhile -> 409', async () => {
      await api('PATCH', `/api/bookings/${accepted._id}/reschedule`, { token: S3.token, body: { bookingDate: day(13), bookingTime: '12:00' } });
      assert.equal((await book(S1, P, day(13), '12:00')).status, 201);
      const res = await api('PATCH', `/api/bookings/${accepted._id}/reschedule/respond`, { token: P.token, body: { action: 'accept' } });
      assert.equal(res.status, 409, res.text);
    });

    it('starting work closes a still-pending request', async () => {
      const st = await api('PATCH', `/api/bookings/${accepted._id}/start`, { token: P.token });
      assert.equal(st.status, 200, st.text);
      assert.equal(st.body.data.rescheduleRequest.status, 'rejected');
      assert.equal((await api('PATCH', `/api/bookings/${accepted._id}/reschedule`, { token: S3.token, body: { bookingDate: day(20), bookingTime: '10:00' } })).status, 400);
    });
  });

  it('lists: filters, search, pagination, stats', async () => {
    const all = await api('GET', '/api/bookings/seeker?limit=2', { token: S1.token });
    assert.equal(all.status, 200);
    assert.ok(all.body.data.bookings.length <= 2);
    assert.ok(all.body.data.pagination.total >= 3);
    assert.equal(all.body.data.pagination.pages, all.body.data.pagination.totalPages);
    const filtered = await api('GET', '/api/bookings/seeker?status=pending,completed', { token: S1.token });
    assert.ok(filtered.body.data.bookings.every((b) => ['pending', 'completed'].includes(b.status)));
    const searched = await api('GET', `/api/bookings/provider?search=${encodeURIComponent(S1.profile.name)}`, { token: P.token });
    assert.ok(searched.body.data.bookings.length >= 1);
    const none = await api('GET', '/api/bookings/provider?search=zzzz-nothing', { token: P.token });
    assert.equal(none.body.data.bookings.length, 0);
    const range = await api('GET', `/api/bookings/provider?from=${day(5)}&to=${day(5)}`, { token: P.token });
    assert.ok(range.body.data.bookings.every((b) => b.slotDate === day(5)));
    assert.ok(range.body.data.stats.total >= 1);
    const arr = await api('GET', '/api/bookings/provider?status=pending&status=accepted', { token: P.token });
    assert.equal(arr.status, 200, 'array-valued status must not 500');
  });
});
