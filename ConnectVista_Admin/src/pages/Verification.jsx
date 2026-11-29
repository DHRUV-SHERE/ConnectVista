import { useState } from 'react';
import toast from 'react-hot-toast';
import { Check, ExternalLink, Eye, FileText, ShieldCheck, X } from 'lucide-react';
import { Button, Modal, PageHeader, Tabs } from '../components/ui';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import { EMPTY_RANGE } from '../lib/format';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import { useServerList } from '../hooks/useServerList';
import { bulkVerification, getErrorMessage, getVerifications, updateVerification, updateVerificationDocument } from '../services/api';
import { formatDate, formatDateTime, titleCase } from '../lib/format';

const safeUrl = (u) => {
  try {
    const url = new URL(u, window.location.origin);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
};
const isImage = (u) => /\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i.test(u) || /\/image\/upload\//.test(u);

const providerName = (v) => v.providerId?.businessName || v.providerId?.name || 'Unknown provider';

function DocPreview({ doc, onDecide }) {
  const [show, setShow] = useState(false);
  const href = safeUrl(doc.documentUrl);
  const image = href && isImage(href);
  return (
    <li className="rounded-card border border-line p-3">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-control bg-surface-2 text-ink-2"><FileText size={18} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{titleCase(doc.documentType)}</p>
          <p className="text-xs text-ink-3">Uploaded {formatDate(doc.uploadedAt)}</p>
        </div>
        <StatusBadge status={doc.status} />
        {href ? (
          image ? (
            <Button size="sm" variant="secondary" iconLeft={<Eye size={14} />} aria-expanded={show} onClick={() => setShow((s) => !s)}>
              {show ? 'Hide' : 'Preview'}
            </Button>
          ) : (
            <Button as="a" size="sm" variant="secondary" href={href} target="_blank" rel="noopener noreferrer" iconLeft={<ExternalLink size={14} />}>Open</Button>
          )
        ) : <span className="text-xs text-ink-3">No file</span>}
      </div>
      {show && image && (
        <div className="mt-3 overflow-hidden rounded-control border border-line bg-surface-2">
          <img src={href} alt={`${titleCase(doc.documentType)} uploaded by provider`} loading="lazy" className="mx-auto max-h-[60vh] w-auto object-contain" />
          <div className="border-t border-line px-3 py-1.5 text-right">
            <a href={href} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-brand hover:underline">Open full size</a>
          </div>
        </div>
      )}
      {doc.rejectionReason && <p className="mt-2 text-xs text-danger">Reason: {doc.rejectionReason}</p>}
      {onDecide && doc._id && (
        <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          <Button size="xs" variant="danger-soft" iconLeft={<X size={13} />} disabled={doc.status === 'rejected'} onClick={() => onDecide(doc, 'rejected')}>Reject document</Button>
          <Button size="xs" variant="secondary" iconLeft={<Check size={13} />} disabled={doc.status === 'approved'} onClick={() => onDecide(doc, 'approved')}>Approve document</Button>
        </div>
      )}
    </li>
  );
}

export default function Verification() {
  const [tab, setTab] = useState('pending');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);
  const [decision, setDecision] = useState(null); // { rows, status }
  const [docDecision, setDocDecision] = useState(null); // { doc, status }

  const list = useServerList(getVerifications, { status: tab, from: range.from, to: range.to });

  const decide = async (targets, status, reason) => {
    if (status === 'rejected' && (reason || '').length < 3) {
      toast.error('Enter a rejection reason (at least 3 characters).');
      return;
    }
    try {
      if (targets.length === 1) {
        await updateVerification(targets[0]._id, { status, reason: reason || undefined });
        toast.success(`${providerName(targets[0])} ${status}`);
      } else {
        const res = await bulkVerification({ ids: targets.map((v) => v._id), status, ...(reason ? { reason } : {}) });
        const d = res.data?.data || {};
        toast.success(`${d.updated ?? targets.length} ${(d.updated ?? targets.length) === 1 ? 'provider' : 'providers'} ${status}`);
        if (d.notFound?.length) toast.error(`${d.notFound.length} not found`);
      }
      setSelected(null);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setDecision(null);
  };

  const decideDocument = async (doc, status, reason) => {
    if (status === 'rejected' && (reason || '').length < 3) {
      toast.error('Enter a rejection reason (at least 3 characters).');
      return;
    }
    try {
      const res = await updateVerificationDocument(selected._id, doc._id, { status, reason: reason || undefined });
      const { verification, overallStatus } = res.data?.data || {};
      if (verification) {
        setSelected((cur) => (cur ? {
          ...cur,
          status: overallStatus || cur.status,
          rejectionReason: verification.rejectionReason ?? cur.rejectionReason,
          documents: (verification.documents || []).map((d) => ({ ...d, submittedAt: d.uploadedAt || cur.submittedAt })),
        } : cur));
      }
      toast.success(`Document ${status}${overallStatus && overallStatus !== selected.status ? `; verification is now ${overallStatus}` : ''}`);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    setDocDecision(null);
  };

  const columns = [
    { key: 'provider', header: 'Provider', accessor: providerName, primary: true,
      render: (v) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{providerName(v)}</p>
          <p className="truncate text-xs text-ink-3">{v.providerId?.userId?.email || '-'}</p>
        </div>
      ) },
    { key: 'service', header: 'Service', accessor: (v) => (typeof v.service === 'string' ? v.service : v.service?.name) },
    { key: 'docs', header: 'Documents', align: 'right', accessor: (v) => (v.documents || []).length },
    { key: 'submitted', header: 'Submitted', accessor: (v) => new Date(v.submittedAt || v.createdAt).getTime(),
      render: (v) => formatDate(v.submittedAt || v.createdAt), csv: (v) => formatDate(v.submittedAt || v.createdAt) },
    { key: 'status', header: 'Status', accessor: (v) => v.status, render: (v) => <StatusBadge status={v.status} /> },
  ];

  const rowActions = (v) => [
    { label: 'Review documents', icon: Eye, onClick: () => setSelected(v) },
    { label: 'Approve', icon: Check, hidden: v.status === 'approved', onClick: () => setDecision({ rows: [v], status: 'approved' }) },
    { label: 'Reject', icon: X, tone: 'danger', hidden: v.status === 'rejected', onClick: () => setDecision({ rows: [v], status: 'rejected' }) },
  ];

  const bulkActions = [
    { label: 'Approve', icon: Check, onClick: (rs) => setDecision({ rows: rs, status: 'approved' }) },
    { label: 'Reject', icon: X, tone: 'danger', onClick: (rs) => setDecision({ rows: rs, status: 'rejected' }) },
  ];

  const current = selected;

  return (
    <div>
      <PageHeader title="Verification" description="Review provider documents and approve or reject identity and business checks." />
      <Tabs
        value={tab}
        onChange={setTab}
        aria-label="Verification status"
        className="mb-4"
        tabs={[
          { id: 'pending', label: 'Pending', count: tab === 'pending' ? list.total : undefined },
          { id: 'approved', label: 'Approved', count: tab === 'approved' ? list.total : undefined },
          { id: 'rejected', label: 'Rejected', count: tab === 'rejected' ? list.total : undefined },
          { id: 'all', label: 'All', count: tab === 'all' ? list.total : undefined },
        ]}
      />
      <DataTable
        key={tab}
        caption="Provider verifications"
        columns={columns}
        {...list.tableProps}
        searchPlaceholder="Search provider, email, phone"
        exportName="verifications"
        rowActions={rowActions}
        bulkActions={bulkActions}
        onRowClick={setSelected}
        emptyIcon={ShieldCheck}
        emptyTitle={tab === 'pending' ? 'Queue is clear' : 'No verifications here'}
        emptyDescription={tab === 'pending' ? 'No providers are waiting for review.' : 'Nothing matches this status and date range.'}
        filters={<DateRange value={range} onChange={setRange} label="Submitted" />}
      />

      <Modal
        open={!!current}
        onClose={() => setSelected(null)}
        size="lg"
        title={current ? providerName(current) : ''}
        description={current ? `${current.service || 'Service not set'} - submitted ${formatDateTime(current.submittedAt || current.createdAt)}` : ''}
        footer={current && (
          <>
            <Button variant="danger-soft" iconLeft={<X size={15} />} disabled={current.status === 'rejected'} onClick={() => setDecision({ rows: [current], status: 'rejected' })}>Reject</Button>
            <Button iconLeft={<Check size={15} />} disabled={current.status === 'approved'} onClick={() => setDecision({ rows: [current], status: 'approved' })}>Approve</Button>
          </>
        )}
      >
        {current && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
              <span className="flex items-center gap-2">Status <StatusBadge status={current.status} /></span>
              <span>Email <span className="text-ink">{current.providerId?.userId?.email || '-'}</span></span>
              <span>Phone <span className="text-ink">{current.providerId?.userId?.phone || '-'}</span></span>
            </div>
            {current.rejectionReason && current.status === 'rejected' && (
              <p className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">Rejected: {current.rejectionReason}</p>
            )}
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">Documents ({(current.documents || []).length})</h3>
              {(current.documents || []).length ? (
                <ul className="space-y-2">{current.documents.map((d) => <DocPreview key={d._id || d.documentUrl} doc={d} onDecide={(doc, status) => setDocDecision({ doc, status })} />)}</ul>
              ) : (
                <p className="rounded-control bg-surface-2 px-3 py-4 text-center text-sm text-ink-3">No documents uploaded.</p>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!docDecision}
        onClose={() => setDocDecision(null)}
        tone={docDecision?.status === 'rejected' ? 'danger' : 'primary'}
        title={docDecision ? `${docDecision.status === 'approved' ? 'Approve' : 'Reject'} ${titleCase(docDecision.doc.documentType)}?` : ''}
        description={docDecision?.status === 'approved'
          ? 'When every document is approved the provider becomes verified.'
          : 'Rejecting any document marks the whole verification as rejected and tells the provider why.'}
        confirmLabel={docDecision?.status === 'approved' ? 'Approve document' : 'Reject document'}
        reasonLabel={docDecision?.status === 'rejected' ? 'Reason for rejection' : undefined}
        reasonRequired={docDecision?.status === 'rejected'}
        onConfirm={(reason) => decideDocument(docDecision.doc, docDecision.status, reason)}
      />

      <ConfirmDialog
        open={!!decision}
        onClose={() => setDecision(null)}
        tone={decision?.status === 'rejected' ? 'danger' : 'primary'}
        title={decision ? `${decision.status === 'approved' ? 'Approve' : 'Reject'} ${decision.rows.length === 1 ? providerName(decision.rows[0]) : `${decision.rows.length} providers`}?` : ''}
        description={decision?.status === 'approved'
          ? 'The provider will be marked as verified and can accept bookings.'
          : 'The provider is told verification failed and why. They can resubmit documents.'}
        confirmLabel={decision?.status === 'approved' ? 'Approve' : 'Reject'}
        reasonLabel={decision?.status === 'rejected' ? 'Reason for rejection' : 'Note (optional)'}
        reasonRequired={decision?.status === 'rejected'}
        onConfirm={(reason) => decide(decision.rows, decision.status, reason)}
      />
    </div>
  );
}
