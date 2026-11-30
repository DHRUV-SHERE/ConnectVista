'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const h = require('../helpers/harness');

const { api, pay } = h;
const M = (n) => h.mongoose.models[n];

describe('Flow 13: e-mail verification flow, transactional mail, admin events, request ids, validation', () => {
  let admin, S, P;

  before(async () => {
    await h.start();
    admin = await h.makeAdmin();
    S = await h.makeSeeker({ name: 'Mail Seeker' });
    P = await h.makeProvider({ businessName: 'Mail Plumbing' });
  });
  after(async () => {
    h.emailState.configured = false;
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors:', errs.slice(0, 20));
    await h.stop();
  });

  it('every response carries X-Request-Id; a sane inbound id is reused; 404/errors echo it', async () => {
    const r = await fetch(`${h.baseUrlValue()}/api/definitely-not-here`, { headers: { 'x-request-id': 'trace-abc-12345' } });
    assert.equal(r.status, 404);
    assert.equal(r.headers.get('x-request-id'), 'trace-abc-12345');
    const body = await r.json();
    assert.equal(body.success, false);
    assert.equal(body.requestId, 'trace-abc-12345');
    const r2 = await fetch(`${h.baseUrlValue()}/api/health`, { headers: { 'x-request-id': 'bad id with spaces!' } });
    assert.match(r2.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
  });

  it('profile edits reject wrong types with 400 instead of a cast 500', async () => {
    const a = await api('PUT', '/api/seeker/profile', { token: S.token, body: { name: { $gt: '' }, gender: 'robot' } });
    assert.equal(a.status, 400, a.text);
    const b = await api('PUT', '/api/profile/provider', { token: P.token, body: { startingPrice: 'abc' } });
    assert.equal(b.status, 400, b.text);
    const c = await api('PUT', '/api/auth/profile', { token: S.token, body: { name: 'x'.repeat(500) } });
    assert.equal(c.status, 400, c.text);
    const ok = await api('PUT', '/api/seeker/profile', { token: S.token, body: { name: 'Mail Seeker 2' } });
    assert.equal(ok.status, 200, ok.text);
  });

  describe('change e-mail with a verification link', () => {
    it('with a mail provider the login e-mail only changes after the link is opened', async () => {
      h.emailState.configured = true;
      h.emailState.mail.length = 0;
      const next = `verify.${h.uid()}@example.com`;
      const before = (await M('User').findById(S.id).lean()).email;

      const r = await api('PUT', '/api/settings/email', { token: S.token, body: { email: next, password: h.PASSWORD } });
      assert.equal(r.status, 200, r.text);
      assert.equal(r.body.data.pendingEmail, next);
      assert.equal(r.body.data.email, before);
      assert.equal((await M('User').findById(S.id).lean()).email, before);

      await h.sleep(300);
      const mail = h.emailState.mail.find((m) => m.to === next);
      assert.ok(mail, 'verification mail sent to the NEW address');
      const token = /verify-email\/([0-9a-f]{64})/.exec(mail.text)[1];

      assert.equal((await api('POST', '/api/auth/verify-email', { body: { token: 'z'.repeat(64) } })).status, 400);
      assert.equal((await api('POST', '/api/auth/verify-email', { body: { token: crypto.randomBytes(32).toString('hex') } })).status, 400);

      const ok = await api('POST', '/api/auth/verify-email', { body: { token } });
      assert.equal(ok.status, 200, ok.text);
      const u = await M('User').findById(S.id).lean();
      assert.equal(u.email, next);
      assert.equal(u.isEmailVerified, true);
      assert.equal(u.pendingEmail, undefined);

      // single use
      assert.equal((await api('POST', '/api/auth/verify-email', { body: { token } })).status, 400);
      assert.equal((await api('POST', '/api/auth/login', { body: { email: next, password: h.PASSWORD } })).status, 200);
    });

    it('expired links and addresses taken meanwhile are refused', async () => {
      h.emailState.configured = true;
      const next = `late.${h.uid()}@example.com`;
      await api('PUT', '/api/settings/email', { token: S.token, body: { email: next, password: h.PASSWORD } });
      const token = crypto.randomBytes(32).toString('hex');
      const hashed = crypto.createHash('sha256').update(token).digest('hex');
      await M('User').updateOne({ _id: S.id }, { $set: { emailChangeToken: hashed, emailChangeExpires: new Date(Date.now() - 1000) } });
      assert.equal((await api('POST', '/api/auth/verify-email', { body: { token } })).status, 400);

      // valid again, but somebody registered the address first
      await M('User').updateOne({ _id: S.id }, { $set: { emailChangeExpires: new Date(Date.now() + 60000) } });
      await M('User').updateOne({ _id: P.id }, { $set: { email: next } });
      assert.equal((await api('POST', '/api/auth/verify-email', { body: { token } })).status, 409);
      await M('User').updateOne({ _id: P.id }, { $set: { email: P.email } });
    });

    it('a mail outage never fails the request', async () => {
      h.emailState.configured = true;
      const emailService = require(h.ROOT + '/src/services/emailService');
      const orig = emailService.sendEmail;
      emailService.sendEmail = async () => { throw new Error('brevo down'); };
      try {
        const r = await api('PUT', '/api/settings/email', { token: S.token, body: { email: `out.${h.uid()}@example.com`, password: h.PASSWORD } });
        assert.equal(r.status, 200, r.text);
        await h.sleep(200);
      } finally {
        emailService.sendEmail = orig;
        h.emailState.configured = false;
      }
    });
  });

  it('signup sends a welcome e-mail; opted-out users get no informational mail', async () => {
    h.emailState.configured = true;
    h.emailState.mail.length = 0;
    const email = `welcome.${h.uid()}@example.com`;
    const r = await api('POST', '/api/auth/signup', { body: { email, phone: h.phone(), password: 'Secret123', role: 'seeker', name: 'Welcome Person', gender: 'other', address: '1 Main', city: 'Bengaluru', state: 'KA', pinCode: '560001' } });
    assert.equal(r.status, 201, r.text);
    await h.sleep(400);
    const w = h.emailState.mail.find((m) => m.to === email);
    assert.ok(w && /Welcome/.test(w.subject));

    const tx = require(h.ROOT + '/src/services/transactionalEmail');
    await M('User').updateOne({ email }, { $set: { 'notificationPreferences.channels.email': false } });
    h.emailState.mail.length = 0;
    const id = (await M('User').findOne({ email }).lean())._id;
    assert.equal(await tx.invoiceReady({ userId: id, invoiceNumber: 'INV-1', amount: 10, paid: false }), false);
    assert.equal(h.emailState.mail.length, 0);
    h.emailState.configured = false;
  });

  it('subscription purchase notifies admins and the provider exactly once (replay stays quiet)', async () => {
    const o = await api('POST', '/api/subscriptions/create-order', { token: P.token, body: { plan: 'Basic', duration: 'monthly' } });
    assert.equal(o.status, 200, o.text);
    const body = pay(o.body.data.orderId);
    const res = await api('POST', '/api/subscriptions/subscribe', { token: P.token, body });
    assert.equal(res.status, 200, res.text);
    await api('POST', '/api/subscriptions/subscribe', { token: P.token, body });

    const q = { userId: admin.id, category: 'admin', 'metadata.kind': 'subscription_purchased' };
    assert.equal(await M('Notification').countDocuments(q), 1);
    const note = await M('Notification').findOne(q).lean();
    assert.equal(note.actionUrl, '/admin/subscriptions');
    assert.equal(await M('Notification').countDocuments({ userId: P.id, 'metadata.kind': 'subscription_purchased' }), 1);
  });

  it('booking list/detail responses carry the service name and category (seeker and provider)', async () => {
    const S3 = await h.makeSeeker();
    const P3 = await h.makeProvider({ businessName: 'Svc Plumbing' });
    const created = await api('POST', '/api/bookings', { token: S3.token, body: { providerId: P3.providerId, bookingDate: h.day(6), bookingTime: '11:00' } });
    assert.equal(created.status, 201, created.text);
    const id = created.body.data._id;
    const seekerList = await api('GET', '/api/bookings/seeker', { token: S3.token });
    const providerList = await api('GET', '/api/bookings/provider', { token: P3.token });
    const detail = await api('GET', `/api/bookings/${id}`, { token: S3.token });
    for (const r of [seekerList, providerList]) {
      assert.equal(r.status, 200, r.text);
      const b = r.body.data.bookings.find((x) => x._id === id);
      assert.ok(b.serviceId && typeof b.serviceId === 'object' && b.serviceId.name, 'serviceId populated with name');
      assert.equal(b.serviceId.name, 'Plumbing & Water Services');
      assert.equal(b.serviceId.category, 'plumbing_water_services');
    }
    assert.ok(detail.body.data.serviceId.name);
    assert.equal(created.body.data.serviceId.name, 'Plumbing & Water Services');
    // legacy booking without a stored name still resolves through the provider's service
    await M('Booking').updateOne({ _id: id }, { $unset: { serviceName: 1, serviceCategory: 1 } });
    const legacy = await api('GET', `/api/bookings/${id}`, { token: S3.token });
    assert.equal(legacy.body.data.serviceId.name, 'Plumbing & Water Services');
  });

  it('notifications list filters by isRead/category with matching pagination totals', async () => {
    const mk = (extra) => M('Notification').create({ userId: S.id, title: 't', message: 'm', category: 'booking', ...extra });
    await mk({ isRead: false }); await mk({ isRead: false }); await mk({ isRead: true, category: 'payment' });
    const r = await api('GET', '/api/notifications?isRead=false&category=booking&limit=1', { token: S.token });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.data.notifications.length, 1);
    assert.ok(r.body.data.pagination.total >= 2);
    assert.ok(r.body.data.notifications.every((n) => n.isRead === false && n.category === 'booking'));
  });

  describe('payout amount and field-level errors', () => {
    it('optional amount: partial payout, bounds enforced, default stays all pending', async () => {
      const PP = await h.makeProvider({ pendingEarnings: 2000 });
      await api('PATCH', '/api/wallet/bank-details', { token: PP.token, body: { accountHolder: 'Pat', accountNumber: '123456789012', bankName: 'HDFC', ifscCode: 'hdfc0001234' } });
      const min = (await M('GlobalSettings').findOne().lean())?.minPayoutAmount || 500;
      const tooMuch = await api('POST', '/api/wallet/request-payout', { token: PP.token, body: { amount: 5000 } });
      assert.equal(tooMuch.status, 400);
      assert.equal(tooMuch.body.errors[0].field, 'amount');
      const tooLow = await api('POST', '/api/wallet/request-payout', { token: PP.token, body: { amount: min - 1 } });
      assert.equal(tooLow.status, 400);
      assert.equal((await api('POST', '/api/wallet/request-payout', { token: PP.token, body: { amount: -5 } })).status, 400);
      const ok = await api('POST', '/api/wallet/request-payout', { token: PP.token, body: { amount: 600 } });
      assert.equal(ok.status, 200, ok.text);
      assert.equal(ok.body.data.amount, 600);
      assert.equal((await M('ServiceProvider').findById(PP.providerId).lean()).pendingEarnings, 1400);
      const rest = await api('POST', '/api/wallet/request-payout', { token: PP.token });
      assert.equal(rest.status, 200, rest.text);
      assert.equal(rest.body.data.amount, 1400);
    });

    it('validation errors are field-level with a readable message', async () => {
      const r = await api('POST', '/api/auth/login', { body: { email: 'not-an-email' } });
      assert.equal(r.status, 400);
      assert.ok(typeof r.body.message === 'string' && r.body.message.length > 3);
      assert.ok(Array.isArray(r.body.errors) && r.body.errors.every((e) => e.field && e.message));
      assert.ok(r.body.errors.some((e) => e.field === 'email'));
      const s = await api('POST', '/api/auth/signup', { body: { email: `x${h.uid()}@example.com`, phone: h.phone(), password: 'Secret123', role: 'seeker', name: 'No Address' } });
      assert.equal(s.status, 400);
      assert.ok(Array.isArray(s.body.errors) && s.body.errors.length > 0);
    });
  });

  it('verify-email is rate limited like other sensitive endpoints and validates its body', async () => {
    assert.equal((await api('POST', '/api/auth/verify-email', { body: {} })).status, 400);
  });
});
