'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

let ioClient = null;
try { ioClient = require('socket.io-client').io; } catch (_) {
  try { ioClient = require(require.resolve('socket.io-client', { paths: [process.env.SOCKET_IO_CLIENT_PATH || '.'] })).io; } catch (__) { /* skipped below */ }
}

const { api, day } = h;
const skip = ioClient ? false : 'socket.io-client not installed (npm i --no-save socket.io-client, or set SOCKET_IO_CLIENT_PATH)';

describe('Flow 9: sockets', { skip }, () => {
  let S, P, O, bookingId;
  const open = [];
  const connect = (token) =>
    new Promise((resolve, reject) => {
      const s = ioClient(h.baseUrlValue(), { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false, forceNew: true });
      open.push(s);
      s.once('connect', () => resolve(s));
      s.once('connect_error', (e) => { s.close(); reject(e); });
    });
  const nextEvent = (s, ev, ms = 1500) =>
    new Promise((resolve) => {
      const t = setTimeout(() => { s.off(ev, f); resolve(null); }, ms);
      const f = (data) => { clearTimeout(t); resolve(data); };
      s.once(ev, f);
    });
  const emitAck = (s, ev, payload) => new Promise((resolve) => s.emit(ev, payload, resolve));

  before(async () => {
    await h.start();
    S = await h.makeSeeker();
    P = await h.makeProvider();
    O = await h.makeSeeker();
    const b = await api('POST', '/api/bookings', { token: S.token, body: { providerId: P.providerId, bookingDate: day(3), bookingTime: '10:00' } });
    bookingId = b.body.data._id;
  });
  after(async () => {
    open.forEach((s) => s.close());
    await h.stop();
  });

  it('rejects missing / invalid tokens, accepts a valid one', async () => {
    await assert.rejects(connect(null), /token required/i);
    await assert.rejects(connect('garbage'), /Invalid/i);
    const ok = await connect(S.token);
    assert.ok(ok.connected);
  });

  it('typing / stop_typing are relayed only between booking participants', async () => {
    const [sS, sP, sO] = [await connect(S.token), await connect(P.token), await connect(O.token)];
    const gotP = nextEvent(sP, 'typing');
    const gotO = nextEvent(sO, 'typing', 800);
    const ack = await emitAck(sS, 'typing', { bookingId });
    assert.equal(ack.success, true);
    const ev = await gotP;
    assert.deepEqual(ev, { bookingId, userId: S.id });
    assert.equal(await gotO, null, 'outsider must not receive typing');

    const stopP = nextEvent(sP, 'stop_typing');
    await emitAck(sS, 'stop_typing', { bookingId });
    assert.deepEqual(await stopP, { bookingId, userId: S.id });

    const leakP = nextEvent(sP, 'typing', 800);
    const leakS = nextEvent(sS, 'typing', 800);
    const bad = await emitAck(sO, 'typing', { bookingId });
    assert.equal(bad.success, false);
    assert.match(bad.message, /participant/i);
    assert.equal(await leakP, null);
    assert.equal(await leakS, null);
    assert.equal((await emitAck(sS, 'typing', { bookingId: 'nope' })).success, false);
    assert.equal((await emitAck(sS, 'typing', {})).success, false);
    // provider -> seeker direction
    const gotS = nextEvent(sS, 'typing');
    await emitAck(sP, 'typing', { bookingId });
    assert.deepEqual(await gotS, { bookingId, userId: P.id });
  });

  it('mark_read relays messages_read and REST chat/booking events reach the other party', async () => {
    const sS = await connect(S.token);
    const sP = await connect(P.token);
    const incoming = nextEvent(sP, 'chat:message');
    const send = await api('POST', '/api/chat/send', { token: S.token, body: { bookingId, message: 'ping' } });
    assert.equal(send.status, 201);
    assert.equal((await incoming).message.message, 'ping');
    const readEv = nextEvent(sS, 'messages_read');
    const ack = await emitAck(sP, 'mark_read', { bookingId });
    assert.deepEqual({ s: ack.success, u: ack.updated }, { s: true, u: 1 });
    assert.equal((await readEv).readerId, P.id);
    assert.equal((await emitAck(sP, 'mark_read', { bookingId })).updated, 0);

    const accepted = nextEvent(sS, 'booking:accepted');
    await api('PATCH', `/api/bookings/${bookingId}/accept`, { token: P.token });
    assert.equal((await accepted).booking.status, 'accepted');
  });

  it('logout-all drops live sockets and new connections with the old token are refused', async () => {
    const victim = await h.makeSeeker();
    const live = await connect(victim.token);
    const dropped = new Promise((r) => live.once('disconnect', r));
    const res = await api('POST', '/api/auth/logout-all', { token: victim.token });
    assert.equal(res.status, 200);
    await Promise.race([dropped, h.sleep(3000).then(() => { throw new Error('socket not disconnected by logout-all'); })]);
    await assert.rejects(connect(victim.token), /expired/i);
  });

  it('suspended users cannot connect', async () => {
    const admin = await h.makeAdmin();
    const u = await h.makeSeeker();
    await api('PATCH', `/api/admin/users/${u.id}/status`, { token: admin.token, body: { isActive: false } });
    await assert.rejects(connect(u.token), /expired|not found/i);
  });
});
