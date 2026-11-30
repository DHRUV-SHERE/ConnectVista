import { useState } from 'react';
import toast from 'react-hot-toast';
import { Eye, Flag } from 'lucide-react';
import { Button, Modal, PageHeader, Select, Tabs, Textarea } from '../components/ui';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import FilterSelect from '../components/FilterSelect';
import StatusBadge from '../components/StatusBadge';
import { useServerList } from '../hooks/useServerList';
import { getAdminReports, getErrorMessage, updateAdminReport } from '../services/api';
import { EMPTY_RANGE, formatDate, formatDateTime, titleCase } from '../lib/format';

const TYPES = ['review', 'booking', 'provider', 'seeker'];
const STATUSES = ['open', 'resolved', 'dismissed'];
const person = (u) => (u ? `${u.email} (${u.role})` : 'Unknown');

export default function Reports() {
  const [tab, setTab] = useState('open');
  const [type, setType] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState('resolved');
  const [note, setNote] = useState('');
  const [hideReview, setHideReview] = useState(false);
  const [saving, setSaving] = useState(false);

  const list = useServerList(getAdminReports, { status: tab, targetType: type, from: range.from, to: range.to });
  const counts = list.body?.counts || {};

  const open = (r) => {
    setSelected(r);
    setStatus(r.status === 'open' ? 'resolved' : r.status);
    setNote(r.adminNote || '');
    setHideReview(false);
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateAdminReport(selected._id, { status, adminNote: note, ...(hideReview ? { hideReview: true } : {}) });
      toast.success('Report updated, the reporter was notified');
      setSelected(null);
      list.reload();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'target', header: 'Report', primary: true, accessor: (r) => r.targetType,
      render: (r) => (
        <div className="min-w-0 max-w-sm">
          <p className="truncate font-medium text-ink">{titleCase(r.targetType)}: {titleCase(r.reason)}</p>
          <p className="truncate text-xs text-ink-3">{r.details || 'No details given'}</p>
        </div>
      ),
      csv: (r) => `${r.targetType}: ${r.reason}` },
    { key: 'by', header: 'Reported by', accessor: (r) => r.reporterUserId?.email || '', render: (r) => person(r.reporterUserId), csv: (r) => person(r.reporterUserId) },
    { key: 'against', header: 'About', accessor: (r) => r.againstUserId?.email || '', render: (r) => person(r.againstUserId), csv: (r) => person(r.againstUserId) },
    { key: 'date', header: 'Created', accessor: (r) => new Date(r.createdAt).getTime(), render: (r) => formatDate(r.createdAt), csv: (r) => formatDateTime(r.createdAt) },
    { key: 'status', header: 'Status', accessor: (r) => r.status, render: (r) => <StatusBadge status={r.status} /> },
  ];

  return (
    <div>
      <PageHeader title="Reports" description="Complaints from customers and providers about reviews, bookings and people." />
      <Tabs
        value={tab}
        onChange={setTab}
        aria-label="Report status"
        className="mb-4"
        tabs={[
          { id: 'all', label: 'All', count: tab === 'all' ? list.total : undefined },
          ...STATUSES.map((s) => ({ id: s, label: titleCase(s), count: counts[s] })),
        ]}
      />
      <DataTable
        key={tab}
        caption="Reports"
        columns={columns}
        {...list.tableProps}
        rowKey="_id"
        searchPlaceholder="Search details or reason"
        exportName="reports"
        onRowClick={open}
        rowActions={(r) => [{ label: 'Review', icon: Eye, onClick: () => open(r) }]}
        emptyIcon={Flag}
        emptyTitle="No reports"
        emptyDescription="Reports raised by users will appear here."
        filters={
          <>
            <FilterSelect label="About" value={type} onChange={setType}
              options={[{ value: 'all', label: 'Everything' }, ...TYPES.map((t) => ({ value: t, label: titleCase(t) }))]} />
            <DateRange value={range} onChange={setRange} label="Created" />
          </>
        }
      />

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        size="lg"
        title={selected ? `${titleCase(selected.targetType)} report: ${titleCase(selected.reason)}` : ''}
        description={selected ? formatDateTime(selected.createdAt) : ''}
        footer={<Button loading={saving} onClick={save}>Save outcome</Button>}
      >
        {selected && (
          <div className="space-y-4">
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="text-ink-3">Reported by</dt><dd className="text-ink">{person(selected.reporterUserId)}</dd></div>
              <div><dt className="text-ink-3">About</dt><dd className="text-ink">{person(selected.againstUserId)}</dd></div>
              <div className="sm:col-span-2"><dt className="text-ink-3">Target id</dt><dd className="tnum break-all text-ink">{selected.targetId}</dd></div>
            </dl>
            <p className="whitespace-pre-wrap rounded-control bg-surface-2 p-3 text-sm text-ink">{selected.details || 'No details given.'}</p>
            <Select label="Outcome" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="open">Keep open</option>
              <option value="resolved">Resolved (action taken)</option>
              <option value="dismissed">Dismissed (no violation)</option>
            </Select>
            {selected.targetType === 'review' && (
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={hideReview} onChange={(e) => setHideReview(e.target.checked)} />
                Hide the reported review and recalculate the provider rating
              </label>
            )}
            <Textarea label="Message to the reporter" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} hint="Sent with the outcome notification." />
          </div>
        )}
      </Modal>
    </div>
  );
}
