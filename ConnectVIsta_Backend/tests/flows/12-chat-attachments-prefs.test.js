'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api, day } = h;

const upload = (token, bookingId, { name, type, bytes = 64 }) => {
  const form = new FormData();
  form.append('file', new Blob([Buffer.alloc(bytes, 1)], { type }), name);
  return api('POST', `/api/chat/${bookingId}/upload`, { token, form });
};

describe('Flow 12: chat attachments + notification preferences', () => {
  let S, P, O, bookingId;
  before(async () => {
    await h.start();
    S = await h.makeSeeker();
    P = await h.makeProvider();
    O = await h.makeSeeker();
    const b = await api('POST', '/api/bookings', { token: S.token, body: { providerId: P.providerId, bookingDate: day(4), bookingTime: '11:00' } });
    bookingId = b.body.data._id;
  });
  after(async () => { await h.stop(); });

  it('uploads an image and a PDF for a participant', async () => {
    const img = await upload(S.token, bookingId, { name: 'photo.png', type: 'image/png' });
    assert.equal(img.status, 201);
    assert.match(img.body.data.fileUrl, /^https:\/\//);
    assert.equal(img.body.data.fileType, 'image/png');
    const pdf = await upload(P.token, bookingId, { name: 'quote.pdf', type: 'application/pdf' });
    assert.equal(pdf.status, 201);
    assert.equal(pdf.body.data.fileName, 'quote.pdf');
  });

  it('rejects non-participants, anonymous users, bad types and oversize files', async () => {
    assert.equal((await upload(O.token, bookingId, { name: 'a.png', type: 'image/png' })).status, 403);
    assert.equal((await upload(null, bookingId, { name: 'a.png', type: 'image/png' })).status, 401);
    assert.equal((await upload(S.token, bookingId, { name: 'run.exe', type: 'application/octet-stream' })).status, 400);
    assert.equal((await upload(S.token, bookingId, { name: 'fake.pdf', type: 'image/png' })).status, 400);
    assert.equal((await upload(S.token, bookingId, { name: 'big.png', type: 'image/png', bytes: 9 * 1024 * 1024 })).status, 413);
    assert.equal((await upload(S.token, '000000000000000000000000', { name: 'a.png', type: 'image/png' })).status, 404);
  });

  it('sends an attachment-only message and shows it in the conversation list', async () => {
    const up = await upload(S.token, bookingId, { name: 'photo.jpg', type: 'image/jpeg' });
    const send = await api('POST', '/api/chat/send', { token: S.token, body: { bookingId, attachments: [up.body.data] } });
    assert.equal(send.status, 201);
    assert.equal(send.body.data.attachments.length, 1);
    const list = await api('GET', `/api/chat/${bookingId}`, { token: P.token });
    assert.equal(list.body.data.at(-1).attachments[0].fileName, 'photo.jpg');
    const conv = await api('GET', '/api/chat/conversations', { token: P.token });
    assert.equal(conv.body.data.find((c) => String(c.bookingId) === bookingId).lastMessage, 'Sent an attachment');
  });

  it('refuses empty messages and non-https / wrong-type attachments', async () => {
    assert.equal((await api('POST', '/api/chat/send', { token: S.token, body: { bookingId, message: '' } })).status, 400);
    const bad = { fileUrl: 'http://x.example/a.png', fileType: 'image/png', fileName: 'a.png' };
    assert.equal((await api('POST', '/api/chat/send', { token: S.token, body: { bookingId, attachments: [bad] } })).status, 400);
    const exe = { fileUrl: 'https://x.example/a.exe', fileType: 'application/x-msdownload', fileName: 'a.exe' };
    assert.equal((await api('POST', '/api/chat/send', { token: S.token, body: { bookingId, attachments: [exe] } })).status, 400);
  });

  it('exposes GET/PUT /api/notifications/preferences and honours the chat toggle', async () => {
    const g = await api('GET', '/api/notifications/preferences', { token: S.token });
    assert.equal(g.status, 200);
    assert.equal(g.body.data.categories.chat, true);
    assert.equal((await api('GET', '/api/notifications/preferences')).status, 401);
    assert.equal((await api('PUT', '/api/notifications/preferences', { token: S.token, body: {} })).status, 400);
    const put = await api('PUT', '/api/notifications/preferences', { token: P.token, body: { categories: { chat: false } } });
    assert.equal(put.status, 200);
    assert.equal(put.body.data.categories.chat, false);
    const count = async () => ((await api('GET', '/api/notifications?category=chat', { token: P.token })).body.data.notifications || []).length;
    const before = await count();
    await api('POST', '/api/chat/send', { token: S.token, body: { bookingId, message: 'muted?' } });
    assert.equal(await count(), before);
    await api('PUT', '/api/notifications/preferences', { token: P.token, body: { categories: { chat: true } } });
    await api('POST', '/api/chat/send', { token: S.token, body: { bookingId, message: 'unmuted' } });
    assert.equal(await count(), before + 1);
  });
});
