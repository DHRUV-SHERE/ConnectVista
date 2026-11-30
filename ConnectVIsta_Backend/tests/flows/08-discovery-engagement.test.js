'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api, day } = h;
const M = (n) => h.mongoose.models[n];
const oid = () => new h.mongoose.Types.ObjectId();
const CAT = 'plumbing_water_services';

describe('Flow 8: discovery, favourites, preferences, chat, reviews, analytics', () => {
  let S, S2, A, B, C, U, admin;
  const here = { lat: 12.9716, lng: 77.5946 };

  before(async () => {
    await h.start();
    admin = await h.makeAdmin();
    S = await h.makeSeeker();
    S2 = await h.makeSeeker();
    A = await h.makeProvider({ businessName: 'Alpha Pipes', minPrice: 300, experienceYears: 10, ...here, category: CAT });
    B = await h.makeProvider({ businessName: 'Beta Pipes', minPrice: 600, experienceYears: 2, lat: 12.98, lng: 77.6, category: CAT });
    C = await h.makeProvider({ businessName: 'Gamma Pipes (far)', lat: 28.6139, lng: 77.209, category: CAT });
    U = await h.makeProvider({ businessName: 'Unverified Pipes', verified: false, ...here, category: CAT });
    await M('ServiceProvider').updateOne({ _id: B.providerId }, { $set: { 'rating.average': 4.5, 'rating.count': 10, totalJobsCompleted: 50 } });
    await M('ServiceProvider').updateOne({ _id: A.providerId }, { $set: { 'rating.average': 3.2, 'rating.count': 4, totalJobsCompleted: 5 } });
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors:', errs.slice(0, 5));
    await h.stop();
  });

  describe('seeker provider listing ($geoNear)', () => {
    const list = (qs, token = S.token) => api('GET', `/api/seeker/services/${CAT}/providers?${qs}`, { token });
    const names = (r) => r.body.data.providers.map((p) => p.businessName);

    it('2dsphere index exists on providers', async () => {
      const idx = await M('ServiceProvider').collection.indexes();
      assert.ok(idx.some((i) => i.key['businessAddress.coordinates'] === '2dsphere'), 'missing 2dsphere index');
    });
    it('nearest first, far / unverified excluded, coordinates present', async () => {
      const r = await list(`lat=${here.lat}&lng=${here.lng}&radius=15`);
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(names(r), ['Alpha Pipes', 'Beta Pipes']);
      const a = r.body.data.providers[0];
      assert.ok(Math.abs(a.latitude - here.lat) < 1e-6 && Math.abs(a.longitude - here.lng) < 1e-6);
      assert.ok(a.distance < 0.1);
      assert.equal(a.serviceDetails.mainService, CAT);
      assert.equal(r.body.data.pagination.total, 2);
      assert.equal(r.body.data.pagination.pages, 1);
      assert.equal(a.bankDetails, undefined);
    });
    it('filters and sorts', async () => {
      const q = `lat=${here.lat}&lng=${here.lng}`;
      assert.deepEqual(names(await list(`${q}&minRating=4`)), ['Beta Pipes']);
      assert.deepEqual(names(await list(`${q}&minPrice=500`)), ['Beta Pipes']);
      assert.deepEqual(names(await list(`${q}&maxPrice=400`)), ['Alpha Pipes']);
      assert.deepEqual(names(await list(`${q}&sortBy=price-high`)), ['Beta Pipes', 'Alpha Pipes']);
      assert.deepEqual(names(await list(`${q}&sort=price`)), ['Alpha Pipes', 'Beta Pipes']);
      assert.deepEqual(names(await list(`${q}&sortBy=rating`)), ['Beta Pipes', 'Alpha Pipes']);
      assert.deepEqual(names(await list(`${q}&sortBy=experience`)), ['Alpha Pipes', 'Beta Pipes']);
      assert.deepEqual(names(await list(`${q}&sortBy=popular`)), ['Beta Pipes', 'Alpha Pipes']);
      const wide = await list(`lat=${here.lat}&lng=${here.lng}&radius=5000`);
      assert.equal(wide.body.data.searchParams.radius, 50, 'radius capped at 50km');
      assert.deepEqual(names(wide), ['Alpha Pipes', 'Beta Pipes']);
      const p2 = await list(`${q}&limit=1&page=2`);
      assert.deepEqual(names(p2), ['Beta Pipes']);
      assert.equal(p2.body.data.pagination.hasMore, false);
      assert.equal((await list(`${q}&limit=1&page=1`)).body.data.pagination.hasMore, true);
    });
    it('available=today honours the provider schedule', async () => {
      const wd = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Kolkata' }).toLowerCase();
      await M('ProviderSchedule').create({ providerId: A.providerId, weeklySchedule: { [wd]: { isAvailable: false, startTime: '09:00', endTime: '18:00' } } });
      const r = await list(`lat=${here.lat}&lng=${here.lng}&available=today`);
      assert.deepEqual(names(r), ['Beta Pipes']);
      assert.equal(r.body.data.searchParams.filters.availableToday, true);
    });
    it('bad input: missing / out-of-range coordinates, array params, wrong role', async () => {
      assert.equal((await list('radius=5')).status, 400);
      assert.equal((await list('lat=200&lng=10')).status, 400);
      assert.ok((await list('lat=12.97&lat=13&lng=77.59&lng=77.6&sortBy=rating&sortBy=price')).status < 500);
      assert.equal((await list(`lat=${here.lat}&lng=${here.lng}`, A.token)).status, 403);
    });
    it('provider detail: verified only, coordinates, hidden reviews excluded', async () => {
      const bk = await M('Booking').create({ seekerId: S.profileId, providerId: A.providerId, serviceId: oid(), bookingDate: new Date(), bookingTime: '10:00', basePrice: 1, totalPrice: 1, status: 'completed' });
      const bk2 = await M('Booking').create({ seekerId: S.profileId, providerId: A.providerId, serviceId: oid(), bookingDate: new Date(), bookingTime: '11:00', basePrice: 1, totalPrice: 1, status: 'completed' });
      await M('Review').create({ bookingId: bk._id, seekerId: S.profileId, providerId: A.providerId, rating: 4, reviewText: 'visible' });
      await M('Review').create({ bookingId: bk2._id, seekerId: S.profileId, providerId: A.providerId, rating: 1, reviewText: 'hidden', isHidden: true });
      const r = await api('GET', `/api/seeker/providers/${A.providerId}`, { token: S.token });
      assert.equal(r.status, 200, r.text);
      assert.equal(r.body.data.provider.latitude, here.lat);
      assert.equal(r.body.data.provider.location.longitude, here.lng);
      assert.equal(r.body.data.reviews.items.length, 1);
      assert.equal(r.body.data.services.mainService, CAT);
      assert.equal((await api('GET', `/api/seeker/providers/${U.providerId}`, { token: S.token })).status, 404);
      assert.equal((await api('GET', '/api/seeker/providers/not-an-id', { token: S.token })).status, 400);
      const svc = await api('GET', `/api/seeker/services?lat=${here.lat}&lng=${here.lng}&radius=15`, { token: S.token });
      assert.equal(svc.status, 200, svc.text);
    });
  });

  describe('favourites', () => {
    it('add / duplicate / payload / check / bulk / remove', async () => {
      const add = await api('POST', '/api/favorites', { token: S.token, body: { providerId: B.providerId } });
      assert.equal(add.status, 201, add.text);
      assert.equal((await api('POST', '/api/favorites', { token: S.token, body: { providerId: B.providerId } })).status, 400);
      assert.equal((await api('POST', '/api/favorites', { token: S.token, body: { providerId: 'a'.repeat(24) } })).status, 404);
      const list = await api('GET', '/api/favorites', { token: S.token });
      assert.equal(list.status, 200, list.text);
      assert.equal(list.body.count, 1);
      const p = list.body.data[0].provider;
      assert.equal(p.category, CAT);
      assert.equal(p.isVerified, true);
      assert.equal(p.latitude, 12.98);
      assert.equal(p.longitude, 77.6);
      assert.equal(p.rating, 4.5);
      assert.equal(p.ratingCount, 10);
      assert.equal((await api('GET', `/api/favorites/check/${B.providerId}`, { token: S.token })).body.isFavorite, true);
      assert.equal((await api('GET', `/api/favorites/check/${B.providerId}`, { token: S2.token })).body.isFavorite, false);
      const bulk = await api('POST', '/api/favorites/check-bulk', { token: S.token, body: { providerIds: [B.providerId, A.providerId] } });
      assert.deepEqual(bulk.body.data, { [B.providerId]: true, [A.providerId]: false });
      assert.equal((await api('DELETE', `/api/favorites/${B.providerId}`, { token: S.token })).status, 200);
      assert.equal((await api('DELETE', `/api/favorites/${B.providerId}`, { token: S.token })).status, 404);
      assert.equal((await api('GET', '/api/favorites', { token: A.token })).status, 403);
    });
  });

  describe('notification preferences', () => {
    it('defaults, partial update, validation, enforcement', async () => {
      const g = await api('GET', '/api/settings/notification-preferences', { token: A.token });
      assert.deepEqual(g.body.data.channels, { inApp: true, email: true, push: true, sms: false });
      assert.deepEqual(g.body.data.categories, { booking: true, payment: true, review: true, chat: true, promotion: false });
      assert.deepEqual(g.body.data.locked, ['system', 'verification']);
      assert.equal((await api('PUT', '/api/settings/notification-preferences', { token: A.token, body: {} })).status, 400);
      assert.equal((await api('PUT', '/api/settings/notification-preferences', { token: A.token, body: { channels: { inApp: 'maybe' } } })).status, 400);
      const put = await api('PUT', '/api/settings/notification-preferences', { token: A.token, body: { categories: { booking: false }, evil: 1 } });
      assert.equal(put.status, 200, put.text);
      assert.equal(put.body.data.categories.booking, false);
      assert.equal(put.body.data.categories.payment, true);

      const before = await M('Notification').countDocuments({ userId: A.id });
      const bk = await api('POST', '/api/bookings', { token: S.token, body: { providerId: A.providerId, bookingDate: day(3), bookingTime: '10:00' } });
      assert.equal(bk.status, 201, bk.text);
      assert.equal(await M('Notification').countDocuments({ userId: A.id }), before, 'booking category muted');
      await api('PUT', '/api/settings/notification-preferences', { token: A.token, body: { categories: { booking: true } } });
      const bk2 = await api('POST', '/api/bookings', { token: S.token, body: { providerId: A.providerId, bookingDate: day(3), bookingTime: '12:00' } });
      assert.equal(bk2.status, 201);
      assert.equal(await M('Notification').countDocuments({ userId: A.id }), before + 1);
      const list = await api('GET', '/api/notifications?category=booking&limit=5', { token: A.token });
      assert.equal(list.body.data.notifications.length, 1);
      assert.equal((await api('GET', '/api/notifications/unread-count', { token: A.token })).body.data.unreadCount, 1);
      assert.equal((await api('GET', '/api/notifications?category=a&category=b', { token: A.token })).status < 500, true, 'array category must not 500');
      assert.equal((await api('PATCH', '/api/notifications/read-all', { token: A.token })).status, 200);
      assert.equal((await api('GET', '/api/notifications/unread-count', { token: A.token })).body.data.unreadCount, 0);
      assert.equal((await api('GET', '/api/settings', { token: A.token })).status, 200);
      assert.equal((await api('PATCH', '/api/settings', { token: A.token, body: { commissionPercentage: 5 } })).status, 403);
      const adm = await api('PATCH', '/api/settings', { token: admin.token, body: { commissionPercentage: 10, minPayoutAmount: 500 } });
      assert.equal(adm.status, 200, adm.text);
    });
  });

  describe('chat', () => {
    let bookingId;
    it('participants send, read and list; strangers are blocked', async () => {
      const b = await api('POST', '/api/bookings', { token: S2.token, body: { providerId: B.providerId, bookingDate: day(4), bookingTime: '10:00' } });
      bookingId = b.body.data._id;
      const send = (token, body) => api('POST', '/api/chat/send', { token, body: { bookingId, ...body } });
      const m1 = await send(S2.token, { message: 'hello provider' });
      assert.equal(m1.status, 201, m1.text);
      assert.equal(m1.body.data.receiverId, B.id);
      assert.equal((await send(S.token, { message: 'intruder' })).status, 403);
      assert.equal((await send(S2.token, { message: '' })).status, 400);
      assert.equal((await send(S2.token, { message: 'x', attachments: [{ fileUrl: 'http://insecure.example/a.png' }] })).status, 400);
      const conv = await api('GET', '/api/chat/conversations', { token: B.token });
      assert.equal(conv.body.data.length, 1);
      assert.equal(conv.body.data[0].unreadCount, 1);
      assert.equal(conv.body.data[0].lastMessage, 'hello provider');
      assert.equal((await api('POST', `/api/chat/${bookingId}/read`, { token: S.token })).status, 403);
      const read = await api('POST', `/api/chat/${bookingId}/read`, { token: B.token });
      assert.equal(read.body.data.updated, 1);
      assert.equal((await api('POST', `/api/chat/${bookingId}/read`, { token: B.token })).body.data.updated, 0);
      assert.equal((await send(B.token, { message: 'hi seeker' })).status, 201);
      const msgs = await api('GET', `/api/chat/${bookingId}`, { token: S2.token });
      assert.deepEqual(msgs.body.data.map((m) => m.message), ['hello provider', 'hi seeker']);
      assert.equal((await api('GET', `/api/chat/${bookingId}`, { token: S.token })).status, 403);
      assert.equal((await api('PATCH', `/api/bookings/${bookingId}/cancel`, { token: S2.token, body: {} })).status, 200);
      assert.equal((await send(S2.token, { message: 'late' })).status, 400, 'chat closed after cancel');
    });
  });

  describe('reviews', () => {
    let done, rev;
    it('review rules, duplicate -> 409, rating recomputed, reply, ownership', async () => {
      const mk = (status) => M('Booking').create({ seekerId: S2.profileId, providerId: C.providerId, serviceId: oid(), bookingDate: new Date(), bookingTime: '10:00', basePrice: 1, totalPrice: 1, status });
      const pending = await mk('pending');
      done = await mk('completed');
      const post = (token, body) => api('POST', '/api/reviews', { token, body });
      assert.equal((await post(S2.token, { bookingId: pending._id, rating: 5 })).status, 400);
      assert.equal((await post(S2.token, { bookingId: done._id, rating: 9 })).status, 400);
      assert.equal((await post(S.token, { bookingId: done._id, rating: 5 })).status, 403);
      assert.equal((await post(C.token, { bookingId: done._id, rating: 5 })).status, 403);
      const ok = await post(S2.token, { bookingId: done._id, rating: 4, reviewText: 'solid' });
      assert.equal(ok.status, 201, ok.text);
      rev = ok.body.data;
      const prov = await M('ServiceProvider').findById(C.providerId);
      assert.deepEqual({ a: prov.rating.average, c: prov.rating.count }, { a: 4, c: 1 });
      assert.equal((await M('Booking').findById(done._id)).isReviewed, true);
      const dup = await post(S2.token, { bookingId: done._id, rating: 2 });
      assert.equal(dup.status, 409, dup.text);
      const race = await Promise.all([1, 2, 3].map(async () => {
        const b = await mk('completed');
        return b;
      }));
      const results = await Promise.all([post(S2.token, { bookingId: race[0]._id, rating: 5 }), post(S2.token, { bookingId: race[0]._id, rating: 5 }), post(S2.token, { bookingId: race[0]._id, rating: 5 })]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
      assert.equal(await M('Review').countDocuments({ bookingId: race[0]._id }), 1);
    });
    it('provider sees summary, replies; strangers cannot', async () => {
      const mine = await api('GET', '/api/reviews/mine?sort=rating-high', { token: C.token });
      assert.equal(mine.status, 200, mine.text);
      assert.equal(mine.body.data.summary.total, 2);
      assert.equal(mine.body.data.summary.needsReplyCount, 2);
      assert.equal((await api('PATCH', `/api/reviews/${rev._id}/reply`, { token: A.token, body: { replyText: 'thanks' } })).status, 403);
      const reply = await api('PATCH', `/api/reviews/${rev._id}/reply`, { token: C.token, body: { replyText: 'thanks!' } });
      assert.equal(reply.status, 200, reply.text);
      assert.equal((await api('GET', '/api/reviews/mine?needsReply=true', { token: C.token })).body.data.reviews.length, 1);
      assert.equal((await api('GET', `/api/reviews/booking/${done._id}`, { token: S2.token })).status, 200);
      assert.equal((await api('GET', `/api/reviews/booking/${done._id}`, { token: S.token })).status, 403);
      assert.equal((await api('GET', `/api/reviews/booking/${done._id}`, { token: admin.token })).status, 200);
      assert.equal((await api('GET', `/api/reviews/provider/${C.providerId}?rating=4`)).body.data.reviews.length, 1);
    });
  });

  describe('provider analytics', () => {
    let P;
    it('seeds paid invoices and reports earnings, series, rates', async () => {
      P = await h.makeProvider({ walletBalance: 500, pendingEarnings: 250 });
      const now = new Date();
      const mkB = (status, extra = {}) => M('Booking').create({ seekerId: S.profileId, providerId: P.providerId, serviceId: oid(), bookingDate: now, bookingTime: '10:00', basePrice: 1, totalPrice: 1, status, ...extra });
      const created = new Date(now.getTime() - 3600e3);
      const accepted = new Date(created.getTime() + 15 * 60000);
      const b1 = await mkB('completed', { createdAt: created, statusHistory: [{ status: 'pending', at: created, by: 'seeker' }, { status: 'accepted', at: accepted, by: 'provider' }] });
      const b2 = await mkB('completed', { createdAt: created });
      await mkB('cancelled');
      await mkB('rejected');
      const inv = (b, method, items, status = 'paid') => {
        const sub = items.reduce((s, i) => s + i.amount, 0);
        return M('Invoice').create({ bookingId: b._id, providerId: P.providerId, seekerId: S.profileId, items, subTotal: sub, platformFee: sub / 10, grandTotal: sub, netEarnings: sub * 0.9, paymentMethod: method, paymentStatus: status, invoiceDate: now });
      };
      await inv(b1, 'cash', [{ description: 'Pipe repair', amount: 1000 }]);
      await inv(b2, 'online', [{ description: ' pipe repair ', amount: 500 }, { description: 'Tap', amount: 100 }]);

      const r = await api('GET', '/api/bookings/provider/analytics', { token: P.token });
      assert.equal(r.status, 200, r.text);
      const d = r.body.data;
      assert.equal(r.headers.get('x-cache'), 'MISS');
      assert.equal(d.earnings.gross, 1600);
      assert.equal(d.earnings.net, 1440);
      assert.equal(d.earnings.platformFee, 160);
      assert.equal(d.earnings.paidInvoices, 2);
      assert.equal(d.earnings.pendingPayout, 250);
      assert.equal(d.earnings.walletBalance, 500);
      assert.deepEqual(d.earnings.byMethod.map((m) => m.method).sort(), ['cash', 'online']);
      assert.equal(d.bookings.total, 4);
      assert.equal(d.bookings.byStatus.completed, 2);
      assert.equal(d.series.length, 30);
      assert.ok(d.series.every((s, i) => i === 0 || s.date > d.series[i - 1].date), 'series sorted');
      assert.equal(d.series.reduce((s, x) => s + x.bookings, 0), 4);
      assert.equal(d.series.reduce((s, x) => s + x.earnings, 0).toFixed(2), '1440.00');
      assert.equal(d.topServices[0].name.trim().toLowerCase(), 'pipe repair');
      assert.equal(d.topServices[0].revenue, 1500);
      assert.equal(d.responseTime.sampleSize, 1);
      assert.ok(Math.abs(d.responseTime.averageMinutes - 15) < 0.1);
      assert.equal(d.rates.cancellation, 25);
      assert.equal(d.rates.completion, 50);
      assert.equal(d.repeatCustomers.customers, 1);
      assert.equal(d.repeatCustomers.rate, 100);
      assert.equal((await api('GET', '/api/bookings/provider/analytics', { token: P.token })).headers.get('x-cache'), 'HIT');
    });
    it('granularity, range limits and bad input', async () => {
      const week = await api('GET', '/api/bookings/provider/analytics?granularity=week', { token: P.token });
      assert.ok(week.body.data.series.every((s) => new Date(`${s.date}T00:00:00Z`).getUTCDay() === 1), 'weeks start on Monday');
      assert.equal(week.body.data.series.reduce((s, x) => s + x.bookings, 0), 4);
      const month = await api('GET', '/api/bookings/provider/analytics?granularity=month', { token: P.token });
      assert.ok(month.body.data.series.every((s) => s.date.endsWith('-01')));
      assert.equal((await api('GET', `/api/bookings/provider/analytics?from=${day(-400)}&to=${day(0)}`, { token: P.token })).status, 400);
      assert.equal((await api('GET', `/api/bookings/provider/analytics?from=${day(1)}&to=${day(-1)}`, { token: P.token })).status, 400);
      assert.ok((await api('GET', '/api/bookings/provider/analytics?from=a&from=b&granularity=day&granularity=week', { token: P.token })).status < 500);
      assert.equal((await api('GET', '/api/bookings/provider/analytics', { token: S.token })).status, 403);
      const empty = await api('GET', '/api/bookings/provider/analytics', { token: A.token });
      assert.equal(empty.body.data.responseTime.averageMinutes, null);
    });
  });
});
