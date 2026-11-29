import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CheckCheck, Eye, Mail, Trash2 } from 'lucide-react';
import { Button, Modal, PageHeader, Select, Tabs, Textarea } from '../components/ui';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import { EMPTY_RANGE } from '../lib/format';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import { useServerList } from '../hooks/useServerList';
import { getErrorMessage } from '../services/api';
import { contactService } from '../services/adminServices';
import { formatDate, formatDateTime, titleCase } from '../lib/format';

const fetchContacts = ({ page, limit, ...filters }) => contactService.getContacts(page, limit, filters);

export default function Contacts() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState('pending');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null); // rows

  const list = useServerList(fetchContacts, { status: tab, from: range.from, to: range.to }, { initialQuery: params.get('q') || '' });

  const open = (c) => { setSelected(c); setStatus(c.status); setNotes(c.adminNotes || ''); };

  const save = async () => {
    setSaving(true);
    try {
      await contactService.updateContact(selected._id, { status, adminNotes: notes });
      toast.success('Contact updated');
      setSelected(null);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const markResolved = async (targets) => {
    const results = await Promise.allSettled(targets.map((c) => contactService.updateContact(c._id, { status: 'resolved' })));
    const ok = targets.filter((_, i) => results[i].status === 'fulfilled');
    if (ok.length) { toast.success(`${ok.length} marked resolved`); list.reload(); }
    const bad = results.find((r) => r.status === 'rejected');
    if (bad) toast.error(`${targets.length - ok.length} failed: ${getErrorMessage(bad.reason)}`);
  };

  const remove = async (targets) => {
    const results = await Promise.allSettled(targets.map((c) => contactService.deleteContact(c._id)));
    const ok = targets.filter((_, i) => results[i].status === 'fulfilled');
    if (ok.length) { toast.success(`${ok.length} deleted`); list.reload(); }
    const bad = results.find((r) => r.status === 'rejected');
    if (bad) toast.error(`${targets.length - ok.length} failed: ${getErrorMessage(bad.reason)}`);
    setRemoving(null);
    setSelected(null);
  };

  const columns = [
    { key: 'name', header: 'From', primary: true,
      render: (c) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{c.name}</p>
          <p className="truncate text-xs text-ink-3">{c.email}</p>
        </div>
      ), accessor: (c) => c.name },
    { key: 'subject', header: 'Subject', className: 'max-w-xs truncate' },
    { key: 'phone', header: 'Phone', defaultHidden: true },
    { key: 'date', header: 'Received', accessor: (c) => new Date(c.createdAt).getTime(), render: (c) => formatDate(c.createdAt), csv: (c) => formatDateTime(c.createdAt) },
    { key: 'message', header: 'Message', defaultHidden: true, hideOnMobile: true, accessor: (c) => c.message },
    { key: 'status', header: 'Status', accessor: (c) => c.status, render: (c) => <StatusBadge status={c.status} /> },
  ];

  return (
    <div>
      <PageHeader title="Contacts" description="Messages from the public contact form." />
      <Tabs
        value={tab}
        onChange={setTab}
        aria-label="Contact status"
        className="mb-4"
        tabs={[
          { id: 'all', label: 'All', count: tab === 'all' ? list.total : undefined },
          { id: 'pending', label: 'Pending', count: tab === 'pending' ? list.total : undefined },
          { id: 'reviewed', label: 'Reviewed', count: tab === 'reviewed' ? list.total : undefined },
          { id: 'resolved', label: 'Resolved', count: tab === 'resolved' ? list.total : undefined },
        ]}
      />
      <DataTable
        key={tab}
        caption="Contact submissions"
        columns={columns}
        {...list.tableProps}
        searchPlaceholder="Search name, email, subject, message"
        exportName="contacts"
        onRowClick={open}
        rowActions={(c) => [
          { label: 'Open', icon: Eye, onClick: () => open(c) },
          { label: 'Mark resolved', icon: CheckCheck, hidden: c.status === 'resolved', onClick: () => markResolved([c]) },
          { label: 'Delete', icon: Trash2, tone: 'danger', onClick: () => setRemoving([c]) },
        ]}
        bulkActions={[
          { label: 'Mark resolved', icon: CheckCheck, onClick: markResolved },
          { label: 'Delete', icon: Trash2, tone: 'danger', onClick: (rs) => setRemoving(rs) },
        ]}
        emptyIcon={Mail}
        emptyTitle="No contact messages"
        emptyDescription="Submissions from the website contact form land here."
        filters={<DateRange value={range} onChange={setRange} label="Received" />}
      />

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        size="lg"
        title={selected?.subject || ''}
        description={selected ? `From ${selected.name} - ${formatDateTime(selected.createdAt)}` : ''}
        footer={
          <>
            <Button variant="danger-soft" iconLeft={<Trash2 size={15} />} onClick={() => setRemoving([selected])}>Delete</Button>
            <Button loading={saving} onClick={save}>Save changes</Button>
          </>
        }
      >
        {selected && (
          <div className="space-y-4">
            <p className="text-sm">
              <a className="font-medium text-brand hover:underline" href={`mailto:${selected.email}`}>{selected.email}</a>
              {selected.phone && <span className="text-ink-3"> - {selected.phone}</span>}
            </p>
            <p className="whitespace-pre-wrap rounded-control bg-surface-2 p-3 text-sm text-ink">{selected.message}</p>
            <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {['pending', 'reviewed', 'resolved'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </Select>
            <Textarea label="Internal notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} hint="Only visible to admins." />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        tone="danger"
        title={removing ? `Delete ${removing.length === 1 ? 'this message' : `${removing.length} messages`}?` : ''}
        description="This permanently removes the submission. It cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => remove(removing)}
      />
    </div>
  );
}
