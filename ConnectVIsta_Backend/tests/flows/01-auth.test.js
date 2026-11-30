'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');
// Generated per run so no password literal lives in the repo
const NEW_PASSWORD = `Aa1!${require('node:crypto').randomBytes(9).toString('hex')}`;

const { api } = h;
const Token = () => h.mongoose.models.Token;
const User = () => h.mongoose.models.User;

describe('Flow 1: auth', () => {
  let seeker, provider, admin;
  const pw = 'Secret123!';

  before(async () => {
    await h.start();
    admin = await h.makeAdmin();
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors:', errs.slice(0, 5));
    await h.stop();
  });

  it('reports index build problems (none expected)', () => {
    assert.deepEqual(h.indexErrors, []);
  });

  it('signs up a seeker and a provider', async () => {
    const e1 = `s${h.uid()}@example.com`;
    const r1 = await api('POST', '/api/auth/signup', {
      body: { email: e1, phone: h.phone(), password: pw, role: 'seeker', name: 'Sam Seeker', gender: 'male', address: '1 Main St', city: 'Bengaluru', state: 'KA', pinCode: '560001' }
    });
    assert.equal(r1.status, 201, r1.text);
    assert.ok(r1.body.data.accessToken);
    assert.ok(r1.cookies.refreshToken);
    assert.equal(r1.body.data.user.password, undefined);
    seeker = { email: e1, id: r1.body.data.user._id };

    const e2 = `p${h.uid()}@example.com`;
    const r2 = await api('POST', '/api/auth/signup', {
      body: {
        email: e2, phone: h.phone(), password: pw, role: 'provider', name: 'Pat Provider', businessName: 'Pat Plumbing',
        street: '5 Lane', city: 'Bengaluru', state: 'KA', pinCode: '560002', startingPrice: 250, description: 'fixes pipes'
      }
    });
    assert.equal(r2.status, 201, r2.text);
    provider = { email: e2, id: r2.body.data.user._id, profileId: r2.body.data.profile._id };

    const dup = await api('POST', '/api/auth/signup', {
      body: { email: e1.toUpperCase(), phone: h.phone(), password: pw, role: 'seeker', name: 'X', gender: 'male', address: 'a', city: 'b', state: 'c', pinCode: '1' }
    });
    assert.equal(dup.status, 400);
  });

  it('login works, wrong password / wrong role are rejected', async () => {
    const ok = await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.body.data.role, 'seeker');
    assert.equal(ok.body.data.user.password, undefined);
    assert.equal((await api('POST', '/api/auth/login', { body: { email: seeker.email, password: 'nope-nope' } })).status, 401);
    assert.equal((await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw, role: 'admin' } })).status, 403);
    const profile = await api('GET', '/api/auth/profile', { token: ok.body.data.accessToken });
    assert.equal(profile.status, 200);
  });

  describe('refresh token rotation', () => {
    let r1, r2;
    it('rotates the refresh token', async () => {
      const login = await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw } });
      r1 = login.cookies.refreshToken;
      const res = await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: r1 } });
      assert.equal(res.status, 200, res.text);
      assert.ok(res.body.data.accessToken);
      r2 = res.cookies.refreshToken;
      assert.ok(r2 && r2 !== r1);
    });

    it('a just-rotated token is re-issued within the grace window', async () => {
      const res = await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: r1 } });
      assert.equal(res.status, 200, res.text);
    });

    it('parallel double refresh both succeed (grace window)', async () => {
      const login = await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw } });
      const tok = login.cookies.refreshToken;
      const [a, b] = await Promise.all([
        api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: tok } }),
        api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: tok } })
      ]);
      assert.deepEqual([a.status, b.status], [200, 200], `${a.text} ${b.text}`);
    });

    it('reuse of an old token outside the grace window revokes every session', async () => {
      const login = await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw } });
      const old = login.cookies.refreshToken;
      const rotated = await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: old } });
      assert.equal(rotated.status, 200);
      const newer = rotated.cookies.refreshToken;
      const crypto = require('crypto');
      const hashed = crypto.createHash('sha256').update(old).digest('hex');
      await Token().updateOne({ refreshToken: hashed }, { $set: { usedAt: new Date(Date.now() - 60000) } });

      const reuse = await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: old } });
      assert.equal(reuse.status, 401);
      assert.match(reuse.body.message, /reuse/i);
      const after = await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: newer } });
      assert.equal(after.status, 401, 'sessions must be revoked after reuse detection');
      assert.equal(await Token().countDocuments({ userId: seeker.id }), 0);
    });

    it('missing / garbage refresh cookie -> 401', async () => {
      assert.equal((await api('POST', '/api/auth/refresh-token')).status, 401);
      assert.equal((await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: 'garbage' } })).status, 401);
    });
  });

  it('logout-all rejects the old access token and refresh tokens', async () => {
    const login = await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw } });
    const access = login.body.data.accessToken;
    const refresh = login.cookies.refreshToken;
    assert.equal((await api('GET', '/api/auth/profile', { token: access })).status, 200);
    const out = await api('POST', '/api/auth/logout-all', { token: access });
    assert.equal(out.status, 200);
    const prof = await api('GET', '/api/auth/profile', { token: access });
    assert.equal(prof.status, 401);
    assert.match(prof.body.message, /expired/i);
    assert.equal((await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: refresh } })).status, 401);
  });

  it('logout removes only the presented refresh token', async () => {
    const login = await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw } });
    const out = await api('POST', '/api/auth/logout', { cookies: { refreshToken: login.cookies.refreshToken } });
    assert.equal(out.status, 200);
    assert.equal((await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: login.cookies.refreshToken } })).status, 401);
  });

  it('change-password revokes old tokens but keeps the caller signed in', async () => {
    const login = await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw } });
    const oldAccess = login.body.data.accessToken;
    const oldRefresh = login.cookies.refreshToken;
    const wrong = await api('PUT', '/api/auth/change-password', { token: oldAccess, body: { currentPassword: 'bad-bad', newPassword: 'Another123!' } });
    assert.equal(wrong.status, 400);
    const res = await api('PUT', '/api/auth/change-password', { token: oldAccess, body: { currentPassword: pw, newPassword: 'Another123!' } });
    assert.equal(res.status, 200, res.text);
    assert.ok(res.body.data.accessToken);
    assert.ok(res.cookies.refreshToken);
    assert.equal((await api('GET', '/api/auth/profile', { token: oldAccess })).status, 401);
    assert.equal((await api('GET', '/api/auth/profile', { token: res.body.data.accessToken })).status, 200);
    assert.equal((await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: oldRefresh } })).status, 401);
    assert.equal((await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: res.cookies.refreshToken } })).status, 200);
    assert.equal((await api('POST', '/api/auth/login', { body: { email: seeker.email, password: pw } })).status, 401);
    seeker.pw = 'Another123!';
  });

  describe('forgot / reset password', () => {
    it('never returns the reset token unless EXPOSE_RESET_TOKEN=true', async () => {
      const res = await api('POST', '/api/auth/forgot-password', { body: { email: provider.email } });
      assert.equal(res.status, 200);
      assert.ok(!/resetToken/.test(res.text), 'token leaked');
      const unknown = await api('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.com' } });
      assert.equal(unknown.status, 200);
      assert.equal(unknown.body.message, res.body.message);
    });

    it('with SMTP configured the token is emailed, never returned', async () => {
      h.emailState.configured = true;
      h.emailState.sent.length = 0;
      const res = await api('POST', '/api/auth/forgot-password', { body: { email: provider.email } });
      h.emailState.configured = false;
      assert.equal(res.status, 200);
      assert.ok(!/resetToken/.test(res.text));
      assert.equal(h.emailState.sent.length, 1);
      assert.match(h.emailState.sent[0].token, /^[a-f0-9]{64}$/);
    });

    it('with EXPOSE_RESET_TOKEN=true the token is returned; reset revokes sessions and is single use', async () => {
      const login = await api('POST', '/api/auth/login', { body: { email: provider.email, password: pw } });
      const oldAccess = login.body.data.accessToken;
      const oldRefresh = login.cookies.refreshToken;

      process.env.EXPOSE_RESET_TOKEN = 'true';
      const res = await api('POST', '/api/auth/forgot-password', { body: { email: provider.email } });
      delete process.env.EXPOSE_RESET_TOKEN;
      assert.equal(res.status, 200);
      const token = res.body.data.resetToken;
      assert.match(token, /^[a-f0-9]{64}$/);

      const reset = await api('POST', '/api/auth/reset-password', { body: { token, password: NEW_PASSWORD } });
      assert.equal(reset.status, 200, reset.text);
      assert.equal((await api('GET', '/api/auth/profile', { token: oldAccess })).status, 401);
      assert.equal((await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: oldRefresh } })).status, 401);
      assert.equal((await api('POST', '/api/auth/reset-password', { body: { token, password: 'Again-new1!' } })).status, 400);
      assert.equal((await api('POST', '/api/auth/login', { body: { email: provider.email, password: NEW_PASSWORD } })).status, 200);
    });
  });

  it('suspending a user revokes tokens, blocks login; admin cannot suspend self', async () => {
    const login = await api('POST', '/api/auth/login', { body: { email: provider.email, password: NEW_PASSWORD } });
    const access = login.body.data.accessToken;
    const refresh = login.cookies.refreshToken;

    assert.equal((await api('PATCH', `/api/admin/users/${admin.id}/status`, { token: admin.token, body: { isActive: false } })).status, 400);
    const res = await api('PATCH', `/api/admin/users/${provider.id}/status`, { token: admin.token, body: { isActive: false } });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.data.tokenVersion, undefined);
    assert.equal((await api('GET', '/api/auth/profile', { token: access })).status, 401);
    assert.equal((await api('POST', '/api/auth/refresh-token', { cookies: { refreshToken: refresh } })).status, 401);
    assert.equal((await api('POST', '/api/auth/login', { body: { email: provider.email, password: NEW_PASSWORD } })).status, 401);

    await api('PATCH', `/api/admin/users/${provider.id}/status`, { token: admin.token, body: { isActive: true } });
    assert.equal((await api('POST', '/api/auth/login', { body: { email: provider.email, password: NEW_PASSWORD } })).status, 200);
    assert.equal((await User().findById(provider.id).select('+password')).isActive, true);
  });

  it('rejects missing / malformed / tampered access tokens', async () => {
    assert.equal((await api('GET', '/api/auth/profile')).status, 401);
    assert.equal((await api('GET', '/api/auth/profile', { token: 'abc.def.ghi' })).status, 401);
  });
});
