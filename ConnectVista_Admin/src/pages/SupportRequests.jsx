import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CheckCheck, Eye, LifeBuoy, Trash2 } from 'lucide-react';
import { Button, Modal, PageHeader, Select, Tabs, Textarea } from '../components/ui';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import { EMPTY_RANGE } from '../lib/format';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import { useServerList } from '../hooks/useServerList';
import { getErrorMessage } from '../services/api';
import { supportService } from '../services/adminServices';
import { useAsync } from '../hooks/useData';
import { formatDate, formatDateTime, titleCase } from '../lib/format';

const fetchRequests = ({ page, limit, ...filters }) => supportService.getSupportRequests(page, limit, filters);
const CATEGORIES = ['technical', 'billing', 'account', 'booking', 'verification', 'other'];
const STATUSES = ['open', 'in-progress', 'resolved', 'closed'];
const who = (r) => {
  const name = r.requesterName || r.providerId?.businessName || r.providerId?.name || 'Unknown';
  return `${name} (${r.requesterRole === 'seeker' ? 'customer' : 'provider'})`;
};
const emailOf = (r) => r.providerId?.email || r.requesterUserId?.email;

export default function SupportRequests() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState('all');
  const [category, setCategory] = useState('all');
  const [priority, setPriority] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState('open');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null);

  const list = useServerList(
    fetchRequests,
    { status: tab, category, priority, from: range.from, to: range.to },
    { initialQuery: params.get('q') || '' }
  );

  // per-status counts for the tabs (refreshed whenever the list reloads)
  const stats = useAsync(() => supportService.getSupportStats(), [list.total, tab], { toastError: false });
  const byStatus = Object.fromEntries((stats.data?.data?.byStatus || []).map((x) => [x._id, x.count]));

  const open = (r) => { setSelected(r); setStatus(r.status); setNotes(r.adminNotes || ''); };

  const save = async () => {
    setSaving(true);
    try {
      await supportService.updateSupportRequest(selected._id, { status, adminNotes: notes });
      toast.success('Request updated');
      setSelected(null);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const markResolved = async (targets) => {
    const results = await Promise.allSettled(targets.map((r) => supportService.updateSupportRequest(r._id, { status: 'resolved' })));
    const ok = targets.filter((_, i) => results[i].status === 'fulfilled');
    if (ok.length) { toast.success(`${ok.length} marked resolved`); list.reload(); }
    const bad = results.find((r) => r.status === 'rejected');
    if (bad) toast.error(`${targets.length - ok.length} failed: ${getErrorMessage(bad.reason)}`);
  };

  const remove = async (targets) => {
    const results = await Promise.allSettled(targets.map((r) => supportService.deleteSupportRequest(r._id)));
    const ok = targets.filter((_, i) => results[i].status === 'fulfilled');
    if (ok.length) { toast.success(`${ok.length} deleted`); list.reload(); }
    const bad = results.find((r) => r.status === 'rejected');
    if (bad) toast.error(`${targets.length - ok.length} failed: ${getErrorMessage(bad.reason)}`);
    setRemoving(null);
    setSelected(null);
  };

  const columns = [
    { key: 'title', header: 'Request', primary: true, accessor: (r) => r.title,
      render: (r) => (
        <div className="min-w-0 max-w-sm">
          <p className="truncate font-medium text-ink">{r.title}</p>
          <p className="truncate text-xs text-ink-3">{who(r)}</p>
        </div>
      ) },
    { key: 'category', header: 'Category', accessor: (r) => titleCase(r.category) },
    { key: 'priority', header: 'Priority', accessor: (r) => ['low', 'medium', 'high', 'urgent'].indexOf(r.priority),
      render: (r) => <StatusBadge status={r.priority}>{titleCase(r.priority)}</StatusBadge>, csv: (r) => r.priority },
    { key: 'date', header: 'Created', accessor: (r) => new Date(r.createdAt).getTime(), render: (r) => formatDate(r.createdAt), csv: (r) => formatDateTime(r.createdAt) },
    { key: 'status', header: 'Status', accessor: (r) => r.status, render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <div>
      <PageHeader title="Support requests" description="Help requests raised by providers and customers." />
      <Tabs
        value={tab}
        onChange={setTab}
        aria-label="Request status"
        className="mb-4"
        tabs={[
          { id: 'all', label: 'All', count: stats.data?.data?.total },
          ...STATUSES.map((s) => ({ id: s, label: titleCase(s), count: byStatus[s] ?? 0 })),
        ]}
      />
      <DataTable
        key={tab}
        caption="Support requests"
        columns={columns}
        {...list.tableProps}
        searchPlaceholder="Search title, description, requester"
        exportName="support-requests"
        onRowClick={open}
        rowActions={(r) => [
          { label: 'Open', icon: Eye, onClick: () => open(r) },
          { label: 'Mark resolved', icon: CheckCheck, hidden: r.status === 'resolved' || r.status === 'closed', onClick: () => markResolved([r]) },
          { label: 'Delete', icon: Trash2, tone: 'danger', onClick: () => setRemoving([r]) },
        ]}
        bulkActions={[
          { label: 'Mark resolved', icon: CheckCheck, onClick: markResolved },
          { label: 'Delete', icon: Trash2, tone: 'danger', onClick: (rs) => setRemoving(rs) },
        ]}
        emptyIcon={LifeBuoy}
        emptyTitle="No support requests"
        emptyDescription="Requests from providers and customers will appear here."
        filters={
          <>
            <FilterSelect label="Category" value={category} onChange={setCategory}
              options={[{ value: 'all', label: 'All categories' }, ...CATEGORIES.map((c) => ({ value: c, label: titleCase(c) }))]} />
            <FilterSelect label="Priority" value={priority} onChange={setPriority}
              options={[{ value: 'all', label: 'Any priority' }, ...['low', 'medium', 'high', 'urgent'].map((c) => ({ value: c, label: titleCase(c) }))]} />
            <DateRange value={range} onChange={setRange} label="Created" />
          </>
        }
      />

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        size="lg"
        title={selected?.title || ''}
        description={selected ? `${who(selected)} - ${formatDateTime(selected.createdAt)}` : ''}
        footer={
          <>
            <Button variant="danger-soft" iconLeft={<Trash2 size={15} />} onClick={() => setRemoving([selected])}>Delete</Button>
            <Button loading={saving} onClick={save}>Save changes</Button>
          </>
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <StatusBadge status={selected.priority}>{`${titleCase(selected.priority)} priority`}</StatusBadge>
              <span className="text-ink-3">{titleCase(selected.category)}</span>
              {emailOf(selected) && <a className="text-brand hover:underline" href={`mailto:${emailOf(selected)}`}>{emailOf(selected)}</a>}
            </div>
            <p className="whitespace-pre-wrap rounded-control bg-surface-2 p-3 text-sm text-ink">{selected.description}</p>
            {(selected.attachments || []).length > 0 && (
              <ul className="text-sm">
                {selected.attachments.map((a) => (
                  <li key={a.url}>
                    {/^https?:\/\//i.test(a.url)
                      ? <a className="text-brand hover:underline" href={a.url} target="_blank" rel="noopener noreferrer">{a.filename || 'Attachment'}</a>
                      : a.filename || 'Attachment'}
                  </li>
                ))}
              </ul>
            )}
            <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </Select>
            <Textarea label="Internal notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} hint="Saved on the request for other admins." />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        tone="danger"
        title={removing ? `Delete ${removing.length === 1 ? 'this request' : `${removing.length} requests`}?` : ''}
        description="This permanently removes the request. It cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => remove(removing)}
      />
    </div>
  );
}
