'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');

const { api } = h;
const M = (n) => h.mongoose.models[n];

const uploadForm = (fields) => {
  const form = new FormData();
  for (const f of fields) form.append(f, new Blob([Buffer.from('fake-image-bytes')], { type: 'image/jpeg' }), `${f}.jpg`);
  return form;
};

describe('Flow 2: provider verification', () => {
  let admin, prov, verificationId;

  before(async () => {
    await h.start();
    admin = await h.makeAdmin();
    prov = await h.makeProvider({ verified: false, service: false });
  });
  after(async () => {
    const errs = h.serverErrors();
    if (errs.length) console.log('server errors:', errs.slice(0, 5));
    await h.stop();
  });

  const getVerification = () => M('ProviderVerification').findOne({ providerId: prov.providerId });
  const getProvider = () => M('ServiceProvider').findById(prov.providerId);

  it('rejects an upload without files and an invalid file type', async () => {
    const none = await api('POST', '/api/verification/upload', { token: prov.token, form: new FormData() });
    assert.equal(none.status, 400);
    const form = new FormData();
    form.append('governmentId', new Blob(['x'], { type: 'text/plain' }), 'a.txt');
    const bad = await api('POST', '/api/verification/upload', { token: prov.token, form });
    assert.equal(bad.status, 400, bad.text);
  });

  it('provider uploads documents (stubbed storage); admins are notified', async () => {
    const res = await api('POST', '/api/verification/upload', { token: prov.token, form: uploadForm(['governmentId', 'addressProof']) });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.data.documents.length, 2);
    assert.ok(res.body.data.documents.every((d) => d.documentUrl.startsWith('https://stub.invalid/')));
    verificationId = res.body.data._id;
    assert.equal((await getProvider()).isVerified, false);
    assert.ok((await M('Notification').countDocuments({ userId: admin.id, category: 'admin' })) >= 1);

    const status = await api('GET', '/api/verification/status', { token: prov.token });
    assert.equal(status.status, 200);
    assert.equal(status.body.data.verification.documents.length, 2);
  });

  it('admin lists verifications with pagination/search', async () => {
    const res = await api('GET', '/api/admin/verifications?status=pending&limit=5', { token: admin.token });
    assert.equal(res.status, 200);
    assert.ok(res.body.data.some((v) => v._id === verificationId));
    assert.equal(res.body.pagination.limit, 5);
    const s = await api('GET', `/api/admin/verifications?search=${encodeURIComponent(prov.provider.businessName)}`, { token: admin.token });
    assert.equal(s.body.data.length, 1);
  });

  it('admin rejects one document: reason required, overall rejected, provider notified', async () => {
    const v = await getVerification();
    const gov = v.documents.find((d) => d.documentType === 'government-id');
    const noReason = await api('PATCH', `/api/admin/verifications/${verificationId}/documents/${gov._id}`, { token: admin.token, body: { status: 'rejected' } });
    assert.equal(noReason.status, 400);
    const res = await api('PATCH', `/api/admin/verifications/${verificationId}/documents/${gov._id}`, { token: admin.token, body: { status: 'rejected', reason: 'blurry photo' } });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.body.data.overallStatus, 'rejected');
    const p = await getProvider();
    assert.equal(p.verificationStatus, 'rejected');
    assert.equal(p.isVerified, false);
    assert.equal(await M('Notification').countDocuments({ userId: prov.id, category: 'verification' }), 1);
  });

  it('re-upload replaces the document of the same type and resets to pending', async () => {
    const res = await api('POST', '/api/verification/upload', { token: prov.token, form: uploadForm(['governmentId']) });
    assert.equal(res.status, 200, res.text);
    const v = await getVerification();
    assert.equal(v.documents.length, 2, 'same-type upload must replace, not append');
    assert.equal(v.documents.filter((d) => d.documentType === 'government-id').length, 1);
    assert.equal(v.overallStatus, 'pending');
    const p = await getProvider();
    assert.equal(p.verificationStatus, 'pending');
    assert.equal(p.isVerified, false);
  });

  it('approving every document verifies the provider', async () => {
    const v = await getVerification();
    let last;
    for (const d of v.documents) {
      last = await api('PATCH', `/api/admin/verifications/${verificationId}/documents/${d._id}`, { token: admin.token, body: { status: 'approved' } });
      assert.equal(last.status, 200, last.text);
    }
    assert.equal(last.body.data.overallStatus, 'approved');
    const p = await getProvider();
    assert.equal(p.isVerified, true);
    assert.equal(p.verificationStatus, 'approved');
  });

  it('a verified provider refreshing a document stays verified while review is pending', async () => {
    const res = await api('POST', '/api/verification/upload', { token: prov.token, form: uploadForm(['addressProof']) });
    assert.equal(res.status, 200);
    assert.equal((await getProvider()).isVerified, true);
    assert.equal((await getVerification()).overallStatus, 'pending');
  });

  it('overall PATCH approves remaining pending docs; unknown doc/verification -> 404', async () => {
    const res = await api('PATCH', `/api/admin/verifications/${verificationId}`, { token: admin.token, body: { status: 'approved' } });
    assert.equal(res.status, 200, res.text);
    assert.ok((await getVerification()).documents.every((d) => d.status === 'approved'));
    const bogus = '0'.repeat(24);
    assert.equal((await api('PATCH', `/api/admin/verifications/${bogus}`, { token: admin.token, body: { status: 'approved' } })).status, 404);
    assert.equal((await api('PATCH', `/api/admin/verifications/${verificationId}/documents/${bogus}`, { token: admin.token, body: { status: 'approved' } })).status, 404);
  });

  it('bulk approve / reject', async () => {
    const mk = async () => {
      const p = await h.makeProvider({ verified: false, service: false });
      const v = await M('ProviderVerification').create({
        providerId: p.providerId,
        documents: [{ documentType: 'government-id', documentUrl: 'https://stub.invalid/a.jpg' }, { documentType: 'insurance', documentUrl: 'https://stub.invalid/b.jpg' }]
      });
      return { p, v };
    };
    const [a, b, c] = [await mk(), await mk(), await mk()];
    const bogus = 'f'.repeat(24);

    const ok = await api('POST', '/api/admin/verifications/bulk', { token: admin.token, body: { ids: [a.v._id.toString(), b.v._id.toString(), bogus], status: 'approved' } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.body.data.updated, 2);
    assert.deepEqual(ok.body.data.notFound, [bogus]);
    assert.equal((await M('ServiceProvider').findById(a.p.providerId)).isVerified, true);
    assert.ok((await M('ProviderVerification').findById(b.v._id)).documents.every((d) => d.status === 'approved'));

    const noReason = await api('POST', '/api/admin/verifications/bulk', { token: admin.token, body: { ids: [c.v._id.toString()], status: 'rejected' } });
    assert.equal(noReason.status, 400);
    const rej = await api('POST', '/api/admin/verifications/bulk', { token: admin.token, body: { ids: [c.v._id.toString().toUpperCase()], status: 'rejected', reason: 'invalid documents' } });
    assert.equal(rej.status, 200, rej.text);
    assert.equal(rej.body.data.updated, 1, 'ids are matched case-insensitively');
    const pc = await M('ServiceProvider').findById(c.p.providerId);
    assert.equal(pc.verificationStatus, 'rejected');
    assert.equal(pc.isVerified, false);
    assert.equal(await M('Notification').countDocuments({ userId: c.p.id, category: 'verification' }), 1);
  });

  it('non-admin cannot use admin verification endpoints', async () => {
    assert.equal((await api('PATCH', `/api/admin/verifications/${verificationId}`, { token: prov.token, body: { status: 'approved' } })).status, 403);
  });
});
