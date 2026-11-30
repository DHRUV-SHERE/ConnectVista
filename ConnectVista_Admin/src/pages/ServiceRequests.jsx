import { useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Eye, ListPlus, X } from 'lucide-react';
import { Button, Modal, PageHeader, Tabs, Textarea } from '../components/ui';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import { useServerList } from '../hooks/useServerList';
import { getErrorMessage, getServiceRequests, reviewServiceRequest } from '../services/api';
import { formatDate, titleCase } from '../lib/format';

const STATUSES = ['pending', 'approved', 'rejected'];
const provider = (r) => r.providerId?.businessName || r.providerId?.name || 'Unknown provider';

export default function ServiceRequests() {
  const [tab, setTab] = useState('pending');
  const [target, setTarget] = useState(null); // { row, status }
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState(null);

  const list = useServerList(getServiceRequests, { status: tab });
  const counts = list.body?.counts || {};

  const ask = (row, status) => { setTarget({ row, status }); setNote(''); };

  const submit = async () => {
    setSaving(true);
    try {
      await reviewServiceRequest(target.row._id, { status: target.status, note });
      toast.success(target.status === 'approved' ? 'Approved and added to the catalog' : 'Request rejected');
      setTarget(null);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'name', header: 'Requested service', primary: true, accessor: (r) => r.customService?.name || '',
      render: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{r.customService?.name || 'Unnamed'}</p>
          <p className="truncate text-xs text-ink-3">{provider(r)}{r.providerId?.userId?.email ? ` - ${r.providerId.userId.email}` : ''}</p>
        </div>
      ) },
    { key: 'price', header: 'Price range', accessor: (r) => r.minPrice || 0, render: (r) => `₹${r.minPrice ?? 0} - ₹${r.maxPrice ?? 0}`, csv: (r) => `${r.minPrice ?? 0}-${r.maxPrice ?? 0}` },
    { key: 'date', header: 'Requested', accessor: (r) => new Date(r.createdAt).getTime(), render: (r) => formatDate(r.createdAt), csv: (r) => formatDate(r.createdAt) },
    { key: 'status', header: 'Status', accessor: (r) => r.customService?.status, render: (r) => <StatusBadge status={r.customService?.status} /> },
  ];

  return (
    <div>
      <PageHeader title="Service requests" description="Services providers asked for because theirs was not in the catalog." />
      <Tabs
        value={tab}
        onChange={setTab}
        aria-label="Request status"
        className="mb-4"
        tabs={STATUSES.map((s) => ({ id: s, label: titleCase(s), count: counts[s] ?? 0 }))}
      />
      <DataTable
        key={tab}
        caption="Service requests"
        columns={columns}
        {...list.tableProps}
        rowKey="_id"
        searchPlaceholder="Search requested service"
        exportName="service-requests"
        onRowClick={setViewing}
        rowActions={(r) => [
          { label: 'View details', icon: Eye, onClick: () => setViewing(r) },
          { label: 'Approve', icon: Check, hidden: r.customService?.status === 'approved', onClick: () => ask(r, 'approved') },
          { label: 'Reject', icon: X, tone: 'danger', hidden: r.customService?.status === 'rejected', onClick: () => ask(r, 'rejected') },
        ]}
        emptyIcon={ListPlus}
        emptyTitle="No requests"
        emptyDescription="Custom services requested by providers will appear here."
      />

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.customService?.name || 'Service request'} description={viewing ? provider(viewing) : ''}
        footer={viewing && viewing.customService?.status === 'pending' ? (
          <>
            <Button variant="danger-soft" onClick={() => { ask(viewing, 'rejected'); setViewing(null); }}>Reject</Button>
            <Button onClick={() => { ask(viewing, 'approved'); setViewing(null); }}>Approve</Button>
          </>
        ) : undefined}>
        {viewing && (
          <dl className="text-sm">
            {[
              ['Status', titleCase(viewing.customService?.status)],
              ['Provider contact', viewing.providerId?.userId?.email],
              ['Price range', `₹${viewing.minPrice ?? 0} - ₹${viewing.maxPrice ?? 0}`],
              ['Requested', formatDate(viewing.createdAt)],
              ['Reviewed', viewing.customService?.reviewedAt ? formatDate(viewing.customService.reviewedAt) : null],
              ['Review note', viewing.customService?.reviewNote],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-2 last:border-0">
                <dt className="text-ink-3">{k}</dt>
                <dd className="min-w-0 break-words text-right text-ink">{v || '-'}</dd>
              </div>
            ))}
          </dl>
        )}
      </Modal>

      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title={target ? `${target.status === 'approved' ? 'Approve' : 'Reject'} "${target.row.customService?.name}"?` : ''}
        description={target?.status === 'approved' ? 'The name is added to the service catalog and the provider is notified.' : 'The provider is notified with your note.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)} disabled={saving}>Cancel</Button>
            <Button variant={target?.status === 'approved' ? 'primary' : 'danger'} loading={saving} onClick={submit}>
              {target?.status === 'approved' ? 'Approve' : 'Reject'}
            </Button>
          </>
        }
      >
        <Textarea label="Note to the provider" hint="Optional" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </div>
  );
}
