'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

let ioClient = null;
try { ioClient = require('socket.io-client').io; } catch (_) {
  try { ioClient = require(require.resolve('socket.io-client', { paths: [process.env.SOCKET_IO_CLIENT_PATH || '.'] })).io; } catch (__) { /* skipped below */ }
}

const { api, day } = h;
const skip = ioClient ? false : 'socket.io-client not installed';

describe('Flow 10: live chat + live notifications', { skip }, () => {
  let S, P, O, bookingId;
  const open = [];
  const connect = (token, extra = {}) =>
    new Promise((resolve, reject) => {
      const s = ioClient(h.baseUrlValue(), { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true, ...extra });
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
  const send = (token, body) => api('POST', '/api/chat/send', { token, body: { bookingId, ...body } });

  before(async () => {
    await h.start();
    S = await h.makeSeeker();
    P = await h.makeProvider();
    O = await h.makeSeeker();
    const b = await api('POST', '/api/bookings', { token: S.token, body: { providerId: P.providerId, bookingDate: day(4), bookingTime: '11:00' } });
    bookingId = b.body.data._id;
  });
  after(async () => {
    open.forEach((s) => s.close());
    await h.stop();
  });

  it('refuses websocket handshakes from foreign browser origins, accepts allowed / absent origins', async () => {
    await assert.rejects(connect(S.token, { extraHeaders: { Origin: 'https://evil.example.com' } }));
    const ok = await connect(S.token, { extraHeaders: { Origin: 'http://localhost:5173' } });
    assert.ok(ok.connected);
  });

  it('delivers a message live to the receiver, echoes to the sender other tab, and reports delivery', async () => {
    const sS1 = await connect(S.token);
    const sS2 = await connect(S.token);
    const sP = await connect(P.token);
    const toP = nextEvent(sP, 'chat:message');
    const echo = nextEvent(sS2, 'chat:message');
    const delivered = nextEvent(sS1, 'messages_delivered');
    const res = await send(S.token, { message: 'hello live', clientId: 'c-1' });
    assert.equal(res.status, 201);
    const ev = await toP;
    assert.equal(ev.message.message, 'hello live');
    assert.equal(ev.bookingId, bookingId);
    const mine = await echo;
    assert.equal(mine.mine, true);
    assert.equal(mine.message._id, res.body.data._id);
    const d = await delivered;
    assert.deepEqual(d.messageIds, [res.body.data._id]);
  });

  it('is idempotent for a retried clientId (no duplicate message)', async () => {
    const a = await send(S.token, { message: 'retry me', clientId: 'c-retry' });
    const b = await send(S.token, { message: 'retry me', clientId: 'c-retry' });
    assert.equal(a.status, 201);
    assert.equal(b.status, 200);
    assert.equal(b.body.data._id, a.body.data._id);
    const list = await api('GET', `/api/chat/${bookingId}`, { token: S.token });
    assert.equal(list.body.data.filter((m) => m.clientId === 'c-retry').length, 1);
  });

  it('creates one chat notification per unread burst, pushes it live, and clears it when read', async () => {
    const fresh = await h.makeProvider();
    const b = await api('POST', '/api/bookings', { token: S.token, body: { providerId: fresh.providerId, bookingDate: day(5), bookingTime: '12:00' } });
    const bid = b.body.data._id;
    const sF = await connect(fresh.token);
    sF.on('notification:counts', () => {});
    const live = nextEvent(sF, 'notification:new');
    await api('POST', '/api/chat/send', { token: S.token, body: { bookingId: bid, message: 'first' } });
    const n = await live;
    assert.equal(n.category, 'chat');
    assert.equal(n.actionUrl, `/service-provider/chat/${bid}`);
    await api('POST', '/api/chat/send', { token: S.token, body: { bookingId: bid, message: 'second' } });
    const list = await api('GET', '/api/notifications?category=chat', { token: fresh.token });
    const chatOnes = list.body.data.notifications.filter((x) => String(x.bookingId?._id || x.bookingId) === bid);
    assert.equal(chatOnes.length, 1, 'only one bell entry per unread burst');

    const counts = nextEvent(sF, 'notification:counts');
    const ack = await new Promise((r) => sF.emit('mark_read', { bookingId: bid }, r));
    assert.equal(ack.updated, 2);
    const c = await counts;
    assert.equal(c.chat, 0);
    const after = await api('GET', '/api/notifications/category-counts', { token: fresh.token });
    assert.equal(after.body.data.chat, 0);
    assert.equal(after.body.data.booking, 1, 'the booking-request notification is untouched');
  });

  it('offline receiver: message persisted, delivery reported on next connect, resync via ?after', async () => {
    const [x, y] = [await h.makeSeeker(), await h.makeProvider()];
    const b = await api('POST', '/api/bookings', { token: x.token, body: { providerId: y.providerId, bookingDate: day(6), bookingTime: '13:00' } });
    const bid = b.body.data._id;
    const sX = await connect(x.token);
    const first = await api('POST', '/api/chat/send', { token: x.token, body: { bookingId: bid, message: 'm1' } });
    const gap = await api('POST', '/api/chat/send', { token: x.token, body: { bookingId: bid, message: 'm2' } });
    assert.equal(gap.status, 201);
    const delivered = nextEvent(sX, 'messages_delivered', 3000);
    await connect(y.token); // receiver comes online
    const d = await delivered;
    assert.equal(d.messageIds.length, 2);
    // resync: everything after m1
    const resync = await api('GET', `/api/chat/${bid}?after=${first.body.data._id}`, { token: y.token });
    assert.deepEqual(resync.body.data.map((m) => m.message), ['m2']);
  });

  it('paginates history with ?before and reports hasMore', async () => {
    const [x, y] = [await h.makeSeeker(), await h.makeProvider()];
    const b = await api('POST', '/api/bookings', { token: x.token, body: { providerId: y.providerId, bookingDate: day(7), bookingTime: '14:00' } });
    const bid = b.body.data._id;
    for (let i = 1; i <= 5; i += 1) {
      await api('POST', '/api/chat/send', { token: x.token, body: { bookingId: bid, message: `p${i}` } });
    }
    const p1 = await api('GET', `/api/chat/${bid}?limit=2`, { token: x.token });
    assert.deepEqual(p1.body.data.map((m) => m.message), ['p4', 'p5']);
    assert.equal(p1.body.pagination.hasMore, true);
    const p2 = await api('GET', `/api/chat/${bid}?limit=2&before=${p1.body.data[0]._id}`, { token: x.token });
    assert.deepEqual(p2.body.data.map((m) => m.message), ['p2', 'p3']);
    const p3 = await api('GET', `/api/chat/${bid}?limit=2&before=${p2.body.data[0]._id}`, { token: x.token });
    assert.deepEqual(p3.body.data.map((m) => m.message), ['p1']);
    assert.equal(p3.body.pagination.hasMore, false);
    assert.equal((await api('GET', `/api/chat/${bid}?before=nope`, { token: x.token })).status, 400);
  });

  it('outsiders cannot send, read or page a conversation', async () => {
    assert.equal((await send(O.token, { message: 'intrude' })).status, 403);
    assert.equal((await api('GET', `/api/chat/${bookingId}`, { token: O.token })).status, 403);
    assert.equal((await api('GET', `/api/chat/${bookingId}?after=${'a'.repeat(24)}`, { token: O.token })).status, 403);
  });

  it('booking lifecycle creates a DB notification AND pushes the full document to the right user', async () => {
    const x = await h.makeSeeker();
    const y = await h.makeProvider();
    const sX = await connect(x.token);
    const sY = await connect(y.token);
    const toProvider = nextEvent(sY, 'notification:new');
    const b = await api('POST', '/api/bookings', { token: x.token, body: { providerId: y.providerId, bookingDate: day(8), bookingTime: '15:00' } });
    const created = await toProvider;
    assert.equal(created.category, 'booking');
    assert.ok(created._id, 'full notification document, not the trimmed copy');

    const toSeeker = nextEvent(sX, 'notification:new');
    await api('PATCH', `/api/bookings/${b.body.data._id}/accept`, { token: y.token });
    const accepted = await toSeeker;
    assert.equal(accepted.category, 'booking');
    assert.match(accepted.title, /accept/i);

    const db = await api('GET', '/api/notifications/unread-count', { token: x.token });
    assert.equal(db.body.data.unreadCount, 1);
  });

  it('read / read-all / delete push fresh unread counts to every tab of the user', async () => {
    const x = await h.makeSeeker();
    const y = await h.makeProvider();
    const tab1 = await connect(x.token);
    const tab2 = await connect(x.token);
    const sY = await connect(y.token);
    for (let i = 0; i < 2; i += 1) {
      const t = nextEvent(sY, 'notification:new');
      await api('POST', '/api/bookings', { token: x.token, body: { providerId: y.providerId, bookingDate: day(9 + i), bookingTime: '16:00' } });
      await t;
    }
    // seeker gets cancel notifications by provider rejecting
    const bookings = await api('GET', '/api/bookings/provider', { token: y.token });
    const list = bookings.body.data?.bookings || bookings.body.data || [];
    for (const bk of list.slice(0, 2)) {
      const got = nextEvent(tab1, 'notification:new');
      await api('PATCH', `/api/bookings/${bk._id}/reject`, { token: y.token, body: { reason: 'busy' } });
      await got;
    }
    const mine = await api('GET', '/api/notifications', { token: x.token });
    const [n1, n2] = mine.body.data.notifications;
    assert.ok(n1 && n2);

    let c = nextEvent(tab2, 'notification:counts');
    await api('PATCH', `/api/notifications/${n1._id}/read`, { token: x.token });
    assert.equal((await c).total, 1);

    c = nextEvent(tab2, 'notification:counts');
    await api('DELETE', `/api/notifications/${n2._id}`, { token: x.token });
    assert.equal((await c).total, 0);

    // notifications belong to their owner
    assert.equal((await api('PATCH', `/api/notifications/${n1._id}/read`, { token: y.token })).status, 404);
    assert.equal((await api('DELETE', `/api/notifications/${n1._id}`, { token: y.token })).status, 404);
  });

  it('caps notification page size', async () => {
    const r = await api('GET', '/api/notifications?limit=100000', { token: S.token });
    assert.equal(r.body.data.pagination.limit, 100);
  });
});
