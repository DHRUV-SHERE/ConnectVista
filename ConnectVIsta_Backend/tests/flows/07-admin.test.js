'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api, day } = h;
const M = (n) => h.mongoose.models[n];
const oid = () => new h.mongoose.Types.ObjectId();

describe('Flow 7: admin', () => {
  let admin, seeker, provider, seekers, bookings = [];

  const ROUTES = [
    ['GET', '/api/admin/dashboard/stats'], ['GET', '/api/admin/stats/dashboard'], ['GET', '/api/admin/users'],
    ['GET', '/api/admin/providers'], ['GET', '/api/admin/seekers'], ['POST', '/api/admin/users/bulk-status', { ids: ['a'.repeat(24)], isActive: false }],
    ['PATCH', `/api/admin/users/${'a'.repeat(24)}/status`, { isActive: false }], ['GET', '/api/admin/bookings'], ['GET', '/api/admin/revenue'],
    ['GET', '/api/admin/verifications'], ['POST', '/api/admin/verifications/bulk', { ids: ['a'.repeat(24)], status: 'approved' }],
    ['PATCH', `/api/admin/verifications/${'a'.repeat(24)}`, { status: 'approved' }],
    ['PATCH', `/api/admin/verifications/${'a'.repeat(24)}/documents/${'b'.repeat(24)}`, { status: 'approved' }],
    ['GET', '/api/admin/reviews'], ['PATCH', `/api/admin/reviews/${'a'.repeat(24)}/flag`, {}], ['PATCH', `/api/admin/reviews/${'a'.repeat(24)}/unflag`, {}],
    ['PATCH', `/api/admin/reviews/${'a'.repeat(24)}/hide`, {}], ['PATCH', `/api/admin/reviews/${'a'.repeat(24)}/unhide`, {}],
    ['DELETE', `/api/admin/reviews/${'a'.repeat(24)}`], ['GET', '/api/admin/services'], ['POST', '/api/admin/services', { name: 'Zed', category: 'Zed' }],
    ['PUT', `/api/admin/services/${'a'.repeat(24)}`, { name: 'Zed2' }], ['DELETE', `/api/admin/services/${'a'.repeat(24)}`],
    ['GET', '/api/admin/payments/refund-required'], ['POST', `/api/admin/payments/${'a'.repeat(24)}/refund`, {}],
    ['GET', '/api/admin/payouts'], ['PATCH', `/api/admin/payouts/${'a'.repeat(24)}`, { status: 'processing' }], ['GET', '/api/admin/notifications']
  ];

  before(async () => {
    await h.start();
    admin = await h.makeAdmin();
    provider = await h.makeProvider({ businessName: 'Zephyr Plumbing' });
    seekers = await Promise.all([1, 2, 3].map((i) => h.makeSeeker({ name: `Seeker Number${i}` })));
    seeker = seekers[0];
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors:', errs.slice(0, 5));
    await h.stop();
  });

  it('every admin route: 401 without a token, 403 for seeker and provider', async () => {
    for (const [method, url, body] of ROUTES) {
      const anon = await api(method, url, { body });
      assert.equal(anon.status, 401, `${method} ${url} anon -> ${anon.status}`);
      const s = await api(method, url, { token: seeker.token, body });
      assert.equal(s.status, 403, `${method} ${url} seeker -> ${s.status}`);
      const p = await api(method, url, { token: provider.token, body });
      assert.equal(p.status, 403, `${method} ${url} provider -> ${p.status}`);
    }
  });

  describe('seed data', () => {
    it('creates bookings, reviews, subscriptions directly', async () => {
      const now = new Date();
      const mk = (i, status, paymentStatus, createdAt) =>
        M('Booking').create({
          seekerId: seekers[i % 3].profileId, providerId: provider.providerId, serviceId: oid(), bookingDate: new Date(), slotDate: day(i + 1), bookingTime: `${10 + i}:00`,
          basePrice: 100, visitingCharge: 200, platformFee: 20, totalPrice: 220, status, paymentStatus, createdAt
        });
      const old = new Date(now); old.setUTCMonth(old.getUTCMonth() - 5);
      bookings.push(await mk(0, 'completed', 'fully-paid', now), await mk(1, 'completed', 'fully-paid', old), await mk(2, 'pending', 'pending', now), await mk(3, 'cancelled', 'pending', now));
      await M('Subscription').create({ providerId: provider.providerId, plan: 'Basic', amount: 499, duration: 'monthly', endDate: new Date(Date.now() + 30 * 864e5), createdAt: now });
      await M('Subscription').create({ providerId: provider.providerId, plan: 'Business', amount: 1999, duration: 'monthly', status: 'expired', endDate: new Date(Date.now() - 864e5), createdAt: old });
      await M('Review').create({ bookingId: bookings[0]._id, seekerId: seekers[0].profileId, providerId: provider.providerId, rating: 5, reviewText: 'excellent work' });
      await M('Review').create({ bookingId: bookings[1]._id, seekerId: seekers[1].profileId, providerId: provider.providerId, rating: 1, reviewText: 'terrible delay' });
    });
  });

  it('dashboard: shape, counts, cached', async () => {
    const r1 = await api('GET', '/api/admin/stats/dashboard', { token: admin.token });
    assert.equal(r1.status, 200, r1.text);
    const d = r1.body.data;
    assert.equal(r1.headers.get('x-cache'), 'MISS');
    assert.equal(d.counts.users.admins, 1);
    assert.equal(d.counts.users.seekers, 3);
    assert.equal(d.counts.users.providers, 1);
    assert.equal(d.counts.bookings.total, 4);
    assert.equal(d.counts.bookings.completed, 2);
    assert.equal(d.revenue.platformFees, 40);
    assert.equal(d.revenue.subscriptions, 499 + 1999);
    assert.equal(d.revenueByMonth.length, 12);
    const labels = d.revenueByMonth.map((r) => r.label);
    assert.deepEqual(labels, [...labels].sort(), 'chronological');
    assert.equal(d.revenueByMonth.at(-1).bookings, 20);
    assert.ok(d.recentActivity.length > 0 && d.recentActivity.length <= 15);
    assert.equal((await api('GET', '/api/admin/stats/dashboard', { token: admin.token })).headers.get('x-cache'), 'HIT');
    const legacy = await api('GET', '/api/admin/dashboard/stats', { token: admin.token });
    assert.equal(legacy.body.data.totalBookings, 4);
  });

  it('revenue: chronological months across year boundaries, range filters, daily series', async () => {
    const r = await api('GET', '/api/admin/revenue?period=12months', { token: admin.token });
    assert.equal(r.status, 200, r.text);
    const rows = r.body.data.monthlyRevenue;
    assert.ok(rows.length >= 12);
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i].label > rows[i - 1].label, 'monthly rows must be chronological');
    assert.equal(r.body.data.subscriptionRevenue, 2498);
    const week = await api('GET', '/api/admin/revenue?period=7days', { token: admin.token });
    assert.equal(week.body.data.subscriptionRevenue, 499);
    assert.ok(Array.isArray(week.body.data.dailyRevenue));
    const custom = await api('GET', `/api/admin/revenue?from=${day(-1)}&to=${day(1)}`, { token: admin.token });
    assert.equal(custom.status, 200);
    assert.equal((await api('GET', '/api/admin/revenue?from=garbage&period=nonsense', { token: admin.token })).status, 200);
  });

  it('lists: pagination, search, date filters, status filters', async () => {
    const page1 = await api('GET', '/api/admin/users?limit=2&page=1', { token: admin.token });
    assert.equal(page1.body.data.length, 2);
    assert.equal(page1.body.pagination.pages, page1.body.pagination.totalPages);
    assert.equal(page1.body.pagination.total, 5);
    const page3 = await api('GET', '/api/admin/users?limit=2&page=3', { token: admin.token });
    assert.equal(page3.body.data.length, 1);
    assert.equal((await api('GET', '/api/admin/users?limit=5000', { token: admin.token })).body.pagination.limit, 100);
    assert.equal((await api('GET', '/api/admin/users?role=provider', { token: admin.token })).body.data.length, 1);
    assert.equal((await api('GET', `/api/admin/users?search=${encodeURIComponent(seekers[1].email.toUpperCase())}`, { token: admin.token })).body.data.length, 1);
    assert.equal((await api('GET', '/api/admin/users?search=Number2', { token: admin.token })).body.data.length, 1, 'profile name search');
    assert.equal((await api('GET', '/api/admin/users?search=(.*', { token: admin.token })).body.data.length, 0, 'regex chars are escaped');
    assert.equal((await api('GET', `/api/admin/users?from=${day(1)}`, { token: admin.token })).body.data.length, 0);
    assert.equal((await api('GET', `/api/admin/users?from=${day(-1)}&to=${day(0)}`, { token: admin.token })).body.data.length, 5, 'date-only to is inclusive');
    assert.equal((await api('GET', '/api/admin/users?status=inactive', { token: admin.token })).body.data.length, 0);
    assert.equal((await api('GET', '/api/admin/providers?search=zephyr', { token: admin.token })).body.data.length, 1);
    assert.equal((await api('GET', '/api/admin/providers?status=approved', { token: admin.token })).body.data.length, 1);
    assert.equal((await api('GET', '/api/admin/seekers?search=Number3', { token: admin.token })).body.data.length, 1);
    const sk = await api('GET', '/api/admin/seekers', { token: admin.token });
    assert.ok(sk.body.data.some((s) => s.totalBookings >= 1));
    assert.equal((await api('GET', '/api/admin/bookings?status=completed', { token: admin.token })).body.pagination.total, 2);
    assert.equal((await api('GET', '/api/admin/bookings?paymentStatus=fully-paid', { token: admin.token })).body.pagination.total, 2);
    assert.equal((await api('GET', '/api/admin/bookings?search=Zephyr', { token: admin.token })).body.pagination.total, 4);
    assert.equal((await api('GET', `/api/admin/bookings?search=${bookings[0]._id}`, { token: admin.token })).body.pagination.total, 1);
    assert.equal((await api('GET', `/api/admin/bookings?dateField=bookingDate&from=${day(5)}`, { token: admin.token })).body.pagination.total, 0);
  });

  it('array / object valued query params never 500', async () => {
    const urls = [
      '/api/admin/users?role=a&role=b&status=x&status=y&search=a&search=b&limit=1&limit=2&page=1&page=2',
      '/api/admin/users?role[$ne]=seeker', '/api/admin/providers?status=a&status=b', '/api/admin/seekers?status=active&status=inactive',
      '/api/admin/bookings?status=a&status=b&paymentStatus=a&paymentStatus=b', '/api/admin/verifications?status=a&status=b',
      '/api/admin/reviews?rating=1&rating=2&flagged=true&flagged=false&providerId=x&providerId=y', '/api/admin/services?category=a&category=b&isActive=true&isActive=false',
      '/api/admin/payouts?status=a&status=b', '/api/admin/payments/refund-required?status=a&status=b', '/api/admin/notifications?isRead=true&isRead=false',
      '/api/admin/revenue?period=7days&period=30days&from=2020-01-01&from=2021-01-01'
    ];
    for (const u of urls) {
      const r = await api('GET', u, { token: admin.token });
      assert.ok(r.status < 500, `${u} -> ${r.status} ${r.text}`);
    }
  });

  it('user lists never leak secrets', async () => {
    await M('User').updateOne({ _id: seeker.id }, { $set: { resetPasswordToken: 'SECRETRESETTOKEN', resetPasswordExpires: new Date() } });
    for (const u of ['/api/admin/users', '/api/admin/seekers', '/api/admin/providers', '/api/admin/bookings', '/api/admin/verifications']) {
      const r = await api('GET', u, { token: admin.token });
      assert.ok(!/SECRETRESETTOKEN|resetPasswordToken|"password"|tokenVersion|\$2[aby]\$/.test(r.text), `${u} leaks a secret`);
    }
  });

  it('bulk user status: skips admins and unknown ids, suspension revokes tokens, reactivation notifies', async () => {
    const bogus = 'e'.repeat(24);
    const res = await api('POST', '/api/admin/users/bulk-status', { token: admin.token, body: { ids: [seekers[1].id, seekers[2].id, admin.id, bogus], isActive: false } });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.data.modified, 2);
    assert.deepEqual(res.body.data.skipped.sort(), [admin.id, bogus].sort());
    assert.equal((await api('GET', '/api/auth/profile', { token: seekers[1].token })).status, 401);
    assert.equal((await api('GET', '/api/auth/profile', { token: admin.token })).status, 200);
    assert.equal((await api('GET', '/api/admin/users?status=inactive', { token: admin.token })).body.data.length, 2);
    const back = await api('POST', '/api/admin/users/bulk-status', { token: admin.token, body: { ids: [seekers[1].id.toUpperCase(), seekers[2].id], isActive: true } });
    assert.equal(back.body.data.modified, 2);
    assert.equal((await M('Notification').countDocuments({ userId: seekers[1].id, category: 'system' })), 1);
    assert.equal((await api('POST', '/api/admin/users/bulk-status', { token: admin.token, body: { ids: [], isActive: true } })).status, 400);
    assert.equal((await api('POST', '/api/admin/users/bulk-status', { token: admin.token, body: { ids: [bogus, bogus], isActive: true } })).status, 400);
  });

  describe('review moderation', () => {
    let reviews;
    const rating = async () => (await M('ServiceProvider').findById(provider.providerId)).rating;
    it('lists with filters', async () => {
      const all = await api('GET', '/api/admin/reviews', { token: admin.token });
      assert.equal(all.body.data.length, 2);
      reviews = all.body.data;
      assert.ok(reviews[0].providerId.businessName);
      assert.equal((await api('GET', '/api/admin/reviews?rating=1', { token: admin.token })).body.data.length, 1);
      assert.equal((await api('GET', '/api/admin/reviews?search=terrible', { token: admin.token })).body.data.length, 1);
      assert.equal((await api('GET', '/api/admin/reviews?search=Number2', { token: admin.token })).body.data.length, 1);
      assert.equal((await api('GET', `/api/admin/reviews?providerId=${provider.providerId}&hidden=false`, { token: admin.token })).body.data.length, 2);
    });
    it('hide / unhide / delete recalculate the provider rating; flag / unflag', async () => {
      const bad = reviews.find((r) => r.rating === 1);
      const hide = await api('PATCH', `/api/admin/reviews/${bad._id}/hide`, { token: admin.token, body: { reason: 'abusive' } });
      assert.equal(hide.status, 200, hide.text);
      assert.deepEqual({ a: hide.body.providerRating.average, c: hide.body.providerRating.count }, { a: 5, c: 1 });
      assert.equal((await rating()).average, 5);
      assert.equal((await api('GET', '/api/admin/reviews?hidden=true', { token: admin.token })).body.data.length, 1);
      const pub = await api('GET', `/api/reviews/provider/${provider.providerId}`, { token: seeker.token });
      assert.equal(pub.body.data.reviews.length, 1);
      assert.equal(pub.body.data.summary.total, 1);
      const unhide = await api('PATCH', `/api/admin/reviews/${bad._id}/unhide`, { token: admin.token });
      assert.equal(unhide.body.providerRating.count, 2);
      assert.equal((await rating()).average, 3);
      const del = await api('DELETE', `/api/admin/reviews/${bad._id}`, { token: admin.token });
      assert.equal(del.status, 200);
      assert.equal((await M('Review').findById(bad._id)).isHidden, true);
      assert.equal((await rating()).count, 1);
      const flag = await api('PATCH', `/api/admin/reviews/${bad._id}/flag`, { token: admin.token, body: { reason: 'spam' } });
      assert.equal(flag.body.data.isFlagged, true);
      assert.equal((await api('GET', '/api/admin/reviews?flagged=true', { token: admin.token })).body.data.length, 1);
      assert.equal((await api('PATCH', `/api/admin/reviews/${bad._id}/unflag`, { token: admin.token })).body.data.isFlagged, false);
      assert.equal((await api('PATCH', `/api/admin/reviews/${'d'.repeat(24)}/hide`, { token: admin.token, body: {} })).status, 404);
    });
  });

  describe('service catalog CRUD', () => {
    let svc;
    it('create / duplicate / validation / list / update', async () => {
      const res = await api('POST', '/api/admin/services', { token: admin.token, body: { name: 'Drone Photography', category: 'Aerial Services', description: 'pics' } });
      assert.equal(res.status, 201, res.text);
      svc = res.body.data;
      assert.equal((await api('POST', '/api/admin/services', { token: admin.token, body: { name: 'Drone Photography', category: 'Aerial Services' } })).status, 409);
      assert.equal((await api('POST', '/api/admin/services', { token: admin.token, body: { name: 'x', category: 'y' } })).status, 400);
      assert.equal((await api('GET', '/api/admin/services?search=drone&isActive=true', { token: admin.token })).body.data.length, 1);
      const upd = await api('PUT', `/api/admin/services/${svc._id}`, { token: admin.token, body: { description: 'new desc' } });
      assert.equal(upd.status, 200, upd.text);
      assert.equal(upd.body.data.description, 'new desc');
      assert.equal((await api('PUT', `/api/admin/services/${svc._id}`, { token: admin.token, body: {} })).status, 400);
      assert.equal((await api('PUT', `/api/admin/services/${'c'.repeat(24)}`, { token: admin.token, body: { name: 'Foo Bar' } })).status, 404);
    });
    it('is merged into the public catalog; deactivation hides it', async () => {
      const cats = await api('GET', '/api/service-catalog/categories', { token: seeker.token });
      assert.ok(cats.body.data.some((c) => c.id === 'aerial_services'), 'new category visible');
      await api('PUT', `/api/admin/services/${svc._id}`, { token: admin.token, body: { isActive: false } });
      const after = await api('GET', '/api/service-catalog/categories', { token: seeker.token });
      assert.ok(!after.body.data.some((c) => c.id === 'aerial_services'));
    });
    it('delete: soft when a provider offers it, hard otherwise', async () => {
      await M('ProviderService').updateOne({ providerId: provider.providerId }, { $set: { 'mainService.name': 'Drone Photography' } });
      const soft = await api('DELETE', `/api/admin/services/${svc._id}`, { token: admin.token });
      assert.equal(soft.status, 200, soft.text);
      assert.equal(soft.body.data.softDeleted, true);
      assert.equal(soft.body.data.providersUsing, 1);
      assert.ok(await M('Service').findById(svc._id));
      await M('ProviderService').updateOne({ providerId: provider.providerId }, { $set: { 'mainService.name': 'plumbing_water_services' } });
      const hard = await api('DELETE', `/api/admin/services/${svc._id}`, { token: admin.token });
      assert.equal(hard.body.data.softDeleted, false);
      assert.equal(await M('Service').findById(svc._id), null);
    });
  });

  it('admin notifications: contact + support events, pending counters, mark read', async () => {
    const contact = await api('POST', '/api/contact', { body: { name: 'Joe', email: 'joe@example.com', subject: 'Hi', message: 'Need help please' } });
    assert.equal(contact.status, 201, contact.text);
    const support = await api('POST', '/api/support', { token: provider.token, body: { title: 'Billing problem', description: 'charged twice', category: 'billing' } });
    assert.equal(support.status, 201, support.text);
    await h.sleep(1500); // notifyAdmins is fire-and-forget
    const res = await api('GET', '/api/admin/notifications', { token: admin.token });
    assert.equal(res.status, 200, res.text);
    assert.ok(res.body.data.length >= 2);
    assert.ok(res.body.data.every((n) => n.category === 'admin'));
    assert.ok(res.body.unreadCount >= 2);
    assert.ok(res.body.pending.contacts >= 1 && res.body.pending.supportTickets >= 1);
    const first = res.body.data[0];
    assert.equal((await api('PATCH', `/api/notifications/${first._id}/read`, { token: admin.token })).status, 200);
    const unread = await api('GET', '/api/admin/notifications?isRead=false', { token: admin.token });
    assert.equal(unread.body.data.length, res.body.unreadCount - 1);
    const sup = await api('GET', '/api/support?search=billing&status=open', { token: admin.token });
    assert.equal(sup.body.data.length >= 1 || sup.body.data.requests?.length >= 1, true, sup.text.slice(0, 200));
    const con = await api('GET', '/api/contact?search=joe', { token: admin.token });
    assert.equal(con.status, 200, con.text);
  });
});
