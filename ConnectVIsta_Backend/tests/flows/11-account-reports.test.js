'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api, day } = h;
const M = (n) => h.mongoose.models[n];

describe('Flow 11: account self-service, time off, reports, support, audit log', () => {
  let admin, S, S2, P;
  const book = (seeker, provider, date, time) =>
    api('POST', '/api/bookings', { token: seeker.token, body: { providerId: provider.providerId, bookingDate: date, bookingTime: time } });

  before(async () => {
    await h.start();
    admin = await h.makeAdmin();
    S = await h.makeSeeker({ name: 'Acc Seeker' });
    S2 = await h.makeSeeker();
    P = await h.makeProvider({ businessName: 'Acc Plumbing' });
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors:', errs.slice(0, 5));
    await h.stop();
  });

  it('PUT /settings/profile updates phone + names; /settings/password changes the password', async () => {
    const r = await api('PUT', '/api/settings/profile', { token: P.token, body: { name: 'New Owner', phone: '+919876543210', businessName: 'Renamed Biz', businessLocation: '9 New Rd' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.data.user.phone, '+919876543210');
    const prov = await M('ServiceProvider').findById(P.providerId).lean();
    assert.equal(prov.businessName, 'Renamed Biz');
    assert.equal(prov.businessAddress.street, '9 New Rd');
    assert.equal((await api('PUT', '/api/settings/profile', { token: P.token, body: {} })).status, 400);
    assert.equal((await api('PUT', '/api/settings/profile', { token: P.token, body: { phone: 'abc' } })).status, 400);

    const bad = await api('PUT', '/api/settings/password', { token: S2.token, body: { currentPassword: 'wrong-wrong', newPassword: 'NewSecret123' } });
    assert.equal(bad.status, 400);
    const ok = await api('PUT', '/api/settings/password', { token: S2.token, body: { currentPassword: h.PASSWORD, newPassword: 'NewSecret123' } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal((await api('POST', '/api/auth/login', { body: { email: S2.email, password: 'NewSecret123' } })).status, 200);
    S2.token = ok.body.data.accessToken; // old token was revoked
  });

  it('GET /settings returns the real subscription as billing info', async () => {
    await M('Subscription').create({ providerId: P.providerId, plan: 'Basic', amount: 499, duration: 'monthly', status: 'active', startDate: new Date(), endDate: new Date(Date.now() + 864e5 * 20) });
    const r = await api('GET', '/api/settings', { token: P.token });
    assert.equal(r.body.data.billing.currentPlan.plan, 'Basic');
    assert.equal(r.body.data.billing.currentPlan.amount, 499);
    assert.equal(r.body.data.billing.recentInvoices.length, 1);
  });

  it('change e-mail needs the password and a free address', async () => {
    const taken = await api('PUT', '/api/settings/email', { token: S.token, body: { email: P.email, password: h.PASSWORD } });
    assert.equal(taken.status, 409);
    assert.equal((await api('PUT', '/api/settings/email', { token: S.token, body: { email: 'x@example.com', password: 'nope-nope' } })).status, 400);
    const ok = await api('PUT', '/api/settings/email', { token: S.token, body: { email: `New.${h.uid()}@Example.com`, password: h.PASSWORD } });
    assert.equal(ok.status, 200, ok.text);
    assert.match(ok.body.data.email, /^new\./);
  });

  it('sessions: list shows devices, one can be revoked, ownership enforced', async () => {
    const email = (await M('User').findById(S.id).lean()).email;
    const l1 = await api('POST', '/api/auth/login', { body: { email, password: h.PASSWORD } });
    const l2 = await api('POST', '/api/auth/login', { body: { email, password: h.PASSWORD } });
    assert.equal(l2.status, 200, l2.text);
    const list = await api('GET', '/api/auth/sessions', { token: l2.body.data.accessToken, cookies: { refreshToken: l2.cookies.refreshToken } });
    assert.equal(list.status, 200, list.text);
    assert.ok(list.body.data.length >= 2);
    assert.equal(list.body.data.filter((s) => s.current).length, 1);
    const other = list.body.data.find((s) => !s.current);
    const foreign = await api('DELETE', `/api/auth/sessions/${other.id}`, { token: S2.token });
    assert.equal(foreign.status, 404);
    assert.equal((await api('DELETE', `/api/auth/sessions/${other.id}`, { token: l2.body.data.accessToken })).status, 200);
    const after = await api('GET', '/api/auth/sessions', { token: l2.body.data.accessToken, cookies: { refreshToken: l2.cookies.refreshToken } });
    assert.equal(after.body.data.some((s) => s.id === other.id), false);
    assert.ok(l1.cookies.refreshToken);
  });

  it('saved addresses: add, default switching, update, delete, cap, seeker only', async () => {
    const a1 = await api('POST', '/api/seeker/addresses', { token: S.token, body: { label: 'Home', street: '1 A St', city: 'Pune', state: 'MH', pinCode: '411001' } });
    assert.equal(a1.status, 201, a1.text);
    assert.equal(a1.body.data[0].isDefault, true); // first one becomes default
    const a2 = await api('POST', '/api/seeker/addresses', { token: S.token, body: { label: 'Work', street: '2 B St', city: 'Pune', state: 'MH', pinCode: '411002', isDefault: true } });
    assert.equal(a2.body.data.filter((a) => a.isDefault).length, 1);
    assert.equal(a2.body.data.find((a) => a.isDefault).label, 'Work');
    const id1 = a2.body.data.find((a) => a.label === 'Home')._id;
    const up = await api('PUT', `/api/seeker/addresses/${id1}`, { token: S.token, body: { isDefault: true, city: 'Mumbai' } });
    assert.equal(up.body.data.find((a) => a.label === 'Home').city, 'Mumbai');
    assert.equal(up.body.data.filter((a) => a.isDefault).length, 1);
    assert.equal((await api('POST', '/api/seeker/addresses', { token: S.token, body: { street: 'x' } })).status, 400);
    assert.equal((await api('POST', '/api/seeker/addresses', { token: P.token, body: { street: 'x', city: 'y', state: 'z', pinCode: '1' } })).status, 403);
    const del = await api('DELETE', `/api/seeker/addresses/${id1}`, { token: S.token });
    assert.equal(del.body.data.length, 1);
    assert.equal(del.body.data[0].isDefault, true);
    assert.equal((await api('DELETE', `/api/seeker/addresses/${id1}`, { token: S.token })).status, 404);
  });

  it('time off: provider blocks a day, booking that day is refused, other days still work, seeker sees it', async () => {
    const off = day(8);
    const set = await api('PUT', '/api/profile/provider/time-off', { token: P.token, body: { days: [{ date: off, reason: 'Festival' }, { date: off }, { date: day(-3) }] } });
    assert.equal(set.status, 200, set.text);
    assert.equal(set.body.data.length, 1); // dedup + past dropped
    assert.equal((await api('PUT', '/api/profile/provider/time-off', { token: P.token, body: { days: [{ date: 'bad' }] } })).status, 400);
    assert.equal((await api('PUT', '/api/profile/provider/time-off', { token: S.token, body: { days: [] } })).status, 403);
    const r = await book(S, P, off, '10:00');
    assert.equal(r.status, 400, r.text);
    assert.match(r.body.message, /leave/i);
    // a weekday that is not the off day (providers default Mon-Fri) should still be bookable on some day in the next 2 weeks
    let ok = null;
    for (let i = 1; i < 14 && !ok; i++) {
      if (day(i) === off) continue;
      const t = await book(S, P, day(i), '10:00');
      if (t.status === 201) ok = t;
    }
    assert.ok(ok, 'booking on a normal day must still work');
    const det = await api('GET', `/api/seeker/providers/${P.providerId}`, { token: S.token });
    assert.deepEqual(det.body.data.schedule.timeOff, [off]);
    const mine = await api('GET', '/api/profile/provider/time-off', { token: P.token });
    assert.equal(mine.body.data[0].reason, 'Festival');
  });

  it('master availability switch blocks new bookings', async () => {
    const P3 = await h.makeProvider();
    await M('ProviderSchedule').create({ providerId: P3.providerId, isAvailable: false });
    const r = await book(S, P3, day(3), '10:00');
    assert.equal(r.status, 400);
    assert.match(r.body.message, /not accepting/i);
  });

  it('reports: provider reports a review; admin sees it, flags review, resolves, reporter is notified', async () => {
    const booking = await M('Booking').findOne({ providerId: P.providerId }).lean();
    await M('Booking').updateOne({ _id: booking._id }, { $set: { status: 'completed' } });
    const rev = await api('POST', '/api/reviews', { token: S.token, body: { bookingId: String(booking._id), rating: 1, reviewText: 'awful and abusive' } });
    assert.equal(rev.status, 201, rev.text);
    const reviewId = rev.body.data._id || rev.body.data.id || rev.body.data.review?._id;
    assert.ok(reviewId, rev.text);

    // wrong role / wrong provider
    assert.equal((await api('POST', '/api/reports', { token: S.token, body: { targetType: 'review', targetId: reviewId, reason: 'abusive' } })).status, 403);
    const stranger = await h.makeProvider();
    assert.equal((await api('POST', '/api/reports', { token: stranger.token, body: { targetType: 'review', targetId: reviewId, reason: 'abusive' } })).status, 403);
    assert.equal((await api('POST', '/api/reports', { body: { targetType: 'review', targetId: reviewId } })).status, 401);

    const rep = await api('POST', '/api/reports', { token: P.token, body: { targetType: 'review', targetId: reviewId, reason: 'abusive', details: 'Contains insults' } });
    assert.equal(rep.status, 201, rep.text);
    assert.equal((await api('POST', '/api/reports', { token: P.token, body: { targetType: 'review', targetId: reviewId, reason: 'fake' } })).status, 409);
    assert.equal((await M('Review').findById(reviewId).lean()).isFlagged, true);

    assert.equal((await api('GET', '/api/admin/reports', { token: P.token })).status, 403);
    const list = await api('GET', '/api/admin/reports?status=open', { token: admin.token });
    assert.equal(list.status, 200, list.text);
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.counts.open, 1);
    await h.sleep(400);
    const adminNotif = await M('Notification').countDocuments({ userId: admin.id, category: 'admin', title: 'New report' });
    assert.equal(adminNotif, 1);
    const dash = await api('GET', '/api/admin/stats/dashboard', { token: admin.token });
    assert.equal(dash.body.data.counts.openReports, 1);

    const upd = await api('PATCH', `/api/admin/reports/${rep.body.data._id}`, { token: admin.token, body: { status: 'resolved', adminNote: 'Review removed', hideReview: true } });
    assert.equal(upd.status, 200, upd.text);
    assert.equal((await M('Review').findById(reviewId).lean()).isHidden, true);
    assert.equal(await M('Notification').countDocuments({ userId: P.id, title: 'Your report was resolved' }), 1);
    const mine = await api('GET', '/api/reports/mine', { token: P.token });
    assert.equal(mine.body.data[0].status, 'resolved');
  });

  it('reports: booking and provider reports need a real relationship', async () => {
    const booking = await M('Booking').findOne({ providerId: P.providerId }).lean();
    const ok = await api('POST', '/api/reports', { token: S.token, body: { targetType: 'booking', targetId: String(booking._id), reason: 'no-show' } });
    assert.equal(ok.status, 201, ok.text);
    assert.equal((await api('POST', '/api/reports', { token: S2.token, body: { targetType: 'booking', targetId: String(booking._id), reason: 'no-show' } })).status, 403);
    assert.equal((await api('POST', '/api/reports', { token: S2.token, body: { targetType: 'provider', targetId: P.providerId, reason: 'safety' } })).status, 403);
    assert.equal((await api('POST', '/api/reports', { token: S.token, body: { targetType: 'provider', targetId: P.providerId, reason: 'poor-service' } })).status, 201);
    assert.equal((await api('POST', '/api/reports', { token: P.token, body: { targetType: 'seeker', targetId: S.profileId, reason: 'abusive' } })).status, 201);
  });

  it('reviews hidden by an admin notify the author and the provider', async () => {
    const before = await M('Notification').countDocuments({ title: 'Your review was removed' });
    const review = await M('Review').findOne({ isHidden: true }).lean();
    await api('PATCH', `/api/admin/reviews/${review._id}/unhide`, { token: admin.token });
    await api('PATCH', `/api/admin/reviews/${review._id}/hide`, { token: admin.token, body: { reason: 'Policy' } });
    assert.equal(await M('Notification').countDocuments({ title: 'Your review was removed' }), before + 1);
  });

  it('support tickets: seekers can open them, admin sees them and the requester is told about the reply', async () => {
    const t = await api('POST', '/api/support', { token: S.token, body: { title: 'Refund question', description: 'I was charged twice for one visit', category: 'billing' } });
    assert.equal(t.status, 201, t.text);
    assert.equal(t.body.data.requesterRole, 'seeker');
    assert.equal((await api('POST', '/api/support', { token: S.token, body: { title: 'x' } })).status, 400);
    const mine = await api('GET', '/api/support/my-requests', { token: S.token });
    assert.equal(mine.body.data.length, 1);
    assert.equal((await api('GET', '/api/support/my-requests', { token: S2.token })).body.data.length, 0);
    assert.equal((await api('GET', `/api/support/my-requests/${t.body.data._id}`, { token: S2.token })).status, 404);
    assert.equal((await api('GET', `/api/support/my-requests/${t.body.data._id}`, { token: S.token })).status, 200);
    const adminList = await api('GET', '/api/support?search=Acc', { token: admin.token });
    assert.equal(adminList.body.data.length, 1);
    assert.equal(await M('Notification').countDocuments({ userId: admin.id, title: 'New Support Ticket' }), 1);
    const upd = await api('PATCH', `/api/support/${t.body.data._id}`, { token: admin.token, body: { status: 'resolved', adminNotes: 'Refund issued' } });
    assert.equal(upd.status, 200);
    assert.equal(await M('Notification').countDocuments({ userId: S.id, category: 'system', message: /Refund issued/ }), 1);
    // provider tickets still work (legacy providerId path)
    const pt = await api('POST', '/api/support', { token: P.token, body: { title: 'Payout late', description: 'My payout is late by a week' } });
    assert.equal(pt.status, 201, pt.text);
    assert.equal((await api('GET', '/api/support/my-requests', { token: P.token })).body.data.length, 1);
  });

  it('admin audit log records successful mutations (no secrets) and is admin only', async () => {
    await api('PATCH', `/api/admin/users/${S2.id}/status`, { token: admin.token, body: { isActive: false } });
    await api('PATCH', `/api/admin/users/${S2.id}/status`, { token: admin.token, body: { isActive: true } });
    await h.sleep(300); // the log is written after the response
    const r = await api('GET', '/api/admin/audit-logs?search=status', { token: admin.token });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.body.data.length >= 2);
    assert.equal(r.body.data[0].adminEmail, admin.email);
    assert.equal(r.body.data[0].targetId, S2.id);
    assert.equal((await api('GET', '/api/admin/audit-logs', { token: P.token })).status, 403);
    assert.equal(await M('Notification').countDocuments({ userId: S2.id, title: 'Account reactivated' }), 1);
  });

  it('verification document delete route exists (404 for unknown id, 403 for seeker)', async () => {
    assert.equal((await api('DELETE', `/api/verification/document/${'a'.repeat(24)}`, { token: S.token })).status, 403);
    const r = await api('DELETE', `/api/verification/document/${'a'.repeat(24)}`, { token: P.token });
    assert.equal(r.status, 404);
  });

  it('download-data exports own data only, without secrets', async () => {
    const r = await api('GET', '/api/settings/download-data', { token: S.token });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.data.account.role, 'seeker');
    assert.equal(r.body.data.account.password, undefined);
    assert.ok(r.body.data.bookings.length >= 1);
    assert.equal(r.body.data.supportRequests.length, 1);
    assert.equal(JSON.stringify(r.body).includes(P.email), false);
  });

  it('favourites are keyed by the seeker profile id; legacy user-id rows are migrated', async () => {
    const F = h.mongoose.models.FavoriteServiceProvider;
    const S3 = await h.makeSeeker();
    const P4 = await h.makeProvider();
    await F.create({ seekerId: S3.id, providerId: P4.providerId }); // legacy row written with the User id
    const list = await api('GET', '/api/favorites', { token: S3.token });
    assert.equal(list.status, 200, list.text);
    assert.equal(list.body.data.length, 1);
    assert.equal(await F.countDocuments({ seekerId: S3.profileId }), 1);
    assert.equal(await F.countDocuments({ seekerId: S3.id }), 0);
    const P5 = await h.makeProvider();
    const add = await api('POST', '/api/favorites', { token: S3.token, body: { providerId: P5.providerId } });
    assert.ok([200, 201].includes(add.status), add.text);
    assert.equal(await F.countDocuments({ seekerId: S3.profileId }), 2);
    const chk = await api('GET', `/api/favorites/check/${P5.providerId}`, { token: S3.token });
    assert.equal((chk.body.data ?? chk.body).isFavorite, true, chk.text);
  });

  it('a seeker without a profile can still book (auto-created profile is valid)', async () => {
    const U = await M('User').create({ email: `np${h.uid()}@example.com`, phone: h.phone(), password: h.hash(h.PASSWORD), role: 'seeker' });
    const token = await h.tokenFor(U);
    const P6 = await h.makeProvider();
    let res = null;
    for (let i = 2; i < 12 && !(res && res.status === 201); i++) {
      res = await api('POST', '/api/bookings', { token, body: { providerId: P6.providerId, bookingDate: day(i), bookingTime: '10:00' } });
    }
    assert.equal(res.status, 201, res.text);
    const prof = await M('ServiceSeeker').findOne({ userId: U._id }).lean();
    assert.equal(prof.gender, 'other');
  });

  it('admin subscriptions list: status/plan/search filters and per-status counts', async () => {
    const PA = await h.makeProvider({ businessName: 'Zebra Fixers' });
    await M('Subscription').create([
      { providerId: PA.providerId, plan: 'Professional', amount: 999, duration: 'monthly', status: 'cancelled', startDate: new Date(), endDate: new Date() },
      { providerId: PA.providerId, plan: 'Business', amount: 1999, duration: 'yearly', status: 'active', startDate: new Date(), endDate: new Date(Date.now() + 864e7) }
    ]);
    const all = await api('GET', '/api/subscriptions/all', { token: admin.token });
    assert.equal(all.status, 200, all.text);
    assert.ok(all.body.counts.active >= 1 && all.body.counts.cancelled >= 1);
    const f = await api('GET', '/api/subscriptions/all?status=cancelled&search=zebra', { token: admin.token });
    assert.equal(f.body.data.length, 1);
    assert.equal(f.body.data[0].plan, 'Professional');
    assert.equal((await api('GET', '/api/subscriptions/all?plan=Business&search=zebra', { token: admin.token })).body.data.length, 1);
    assert.equal((await api('GET', '/api/subscriptions/all?search=nomatchxyz', { token: admin.token })).body.data.length, 0);
  });

  it('AI status endpoint is public and reports availability without calling the model', async () => {
    const r = await api('GET', '/api/ai/status');
    assert.equal(r.status, 200);
    assert.equal(typeof r.body.data.available, 'boolean');
  });

  it('a seeker can withdraw an open support ticket, nobody else can', async () => {
    const Sx = await h.makeSeeker();
    const Sy = await h.makeSeeker();
    const t = await api('POST', '/api/support', { token: Sx.token, body: { title: 'Wrong charge', description: 'Charged twice on my card' } });
    assert.equal(t.status, 201, t.text);
    assert.equal((await api('DELETE', `/api/support/my-requests/${t.body.data._id}`, { token: Sy.token })).status, 404);
    assert.equal((await api('DELETE', `/api/support/my-requests/${t.body.data._id}`, { token: Sx.token })).status, 200);
    assert.equal((await api('GET', '/api/support/my-requests', { token: Sx.token })).body.data.length, 0);
  });

  it('custom ("other") service: name is kept, admin is notified, approval adds it to the catalog and tells the provider', async () => {
    const PC = await h.makeProvider({ service: false });
    const bad = await api('POST', '/api/service-catalog/provider/service', { token: PC.token, body: { categoryKey: 'other', minPrice: 100 } });
    assert.equal(bad.status, 400, bad.text);
    const ok = await api('POST', '/api/service-catalog/provider/service', { token: PC.token, body: { categoryKey: 'other', customServiceName: 'Drone Repair', minPrice: 400, maxPrice: 900 } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.body.data.customService.name, 'Drone Repair');
    assert.equal(ok.body.data.customService.status, 'pending');
    await h.sleep(400); // admin notification is fire-and-forget
    assert.equal(await M('Notification').countDocuments({ userId: admin.id, title: 'New custom service request' }), 1);

    assert.equal((await api('GET', '/api/admin/service-requests', { token: PC.token })).status, 403);
    const list = await api('GET', '/api/admin/service-requests?status=pending', { token: admin.token });
    assert.equal(list.status, 200, list.text);
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.counts.pending, 1);

    const id = list.body.data[0]._id;
    assert.equal((await api('PATCH', `/api/admin/service-requests/${id}`, { token: admin.token, body: { status: 'maybe' } })).status, 400);
    const rev = await api('PATCH', `/api/admin/service-requests/${id}`, { token: admin.token, body: { status: 'approved', note: 'Welcome' } });
    assert.equal(rev.status, 200, rev.text);
    assert.ok(await M('Service').findOne({ name: 'Drone Repair' }));
    assert.equal(await M('Notification').countDocuments({ userId: PC.id, title: 'Custom service approved' }), 1);
    assert.equal((await api('GET', '/api/admin/service-requests?status=approved', { token: admin.token })).body.data.length, 1);
  });

  it('admin broadcast reaches the chosen audience only and skips suspended users', async () => {
    const A = await h.makeSeeker();
    const B = await h.makeProvider();
    const C = await h.makeSeeker();
    await M('User').updateOne({ _id: C.id }, { $set: { isActive: false } });
    assert.equal((await api('POST', '/api/admin/broadcast', { token: A.token, body: { audience: 'all', title: 'Hello', message: 'World' } })).status, 403);
    assert.equal((await api('POST', '/api/admin/broadcast', { token: admin.token, body: { audience: 'nobody', title: 'Hello', message: 'World' } })).status, 400);
    const r = await api('POST', '/api/admin/broadcast', { token: admin.token, body: { audience: 'providers', title: 'Maintenance tonight', message: 'The app will be down at 2am', actionUrl: '/service-provider/dashboard' } });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.body.data.sent >= 1);
    assert.equal(await M('Notification').countDocuments({ userId: B.id, title: 'Maintenance tonight' }), 1);
    assert.equal(await M('Notification').countDocuments({ userId: A.id, title: 'Maintenance tonight' }), 0);
    await api('POST', '/api/admin/broadcast', { token: admin.token, body: { audience: 'seekers', title: 'Seeker news', message: 'New features' } });
    assert.equal(await M('Notification').countDocuments({ userId: A.id, title: 'Seeker news' }), 1);
    assert.equal(await M('Notification').countDocuments({ userId: C.id, title: 'Seeker news' }), 0);
  });

  it('account deletion: wrong password, open bookings and wallet block it; then anonymises and revokes', async () => {
    assert.equal((await api('DELETE', '/api/settings/account', { token: S.token, body: { password: 'wrong-wrong' } })).status, 400);
    await M('Booking').updateOne({ seekerId: S.profileId }, { $set: { status: 'accepted' } }); // an open booking
    assert.equal((await api('DELETE', '/api/settings/account', { token: S.token, body: { password: h.PASSWORD } })).status, 409);
    await M('Booking').updateMany({ seekerId: S.profileId }, { $set: { status: 'cancelled' } });
    const del = await api('DELETE', '/api/settings/account', { token: S.token, body: { password: h.PASSWORD } });
    assert.equal(del.status, 200, del.text);
    const u = await M('User').findById(S.id).lean();
    assert.equal(u.isActive, false);
    assert.match(u.email, /^deleted\+/);
    assert.equal((await api('GET', '/api/settings', { token: S.token })).status, 401);

    const PW = await h.makeProvider({ walletBalance: 50 });
    assert.equal((await api('DELETE', '/api/settings/account', { token: PW.token, body: { password: h.PASSWORD } })).status, 409);
    const PD = await h.makeProvider();
    const dp = await api('DELETE', '/api/settings/account', { token: PD.token, body: { password: h.PASSWORD } });
    assert.equal(dp.status, 200, dp.text);
    assert.equal((await M('ServiceProvider').findById(PD.providerId).lean()).isVerified, false);
    assert.equal((await api('DELETE', '/api/settings/account', { token: admin.token, body: { password: h.PASSWORD } })).status, 403);
  });
});
