import { useState } from 'react';
import { Eye, ScrollText } from 'lucide-react';
import { Modal, PageHeader } from '../components/ui';
import DataTable from '../components/DataTable';
import DateRange from '../components/DateRange';
import FilterSelect from '../components/FilterSelect';
import { useServerList } from '../hooks/useServerList';
import { getAuditLogs } from '../services/api';
import { EMPTY_RANGE, formatDateTime } from '../lib/format';

const summary = (s) => Object.entries(s || {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ');

export default function AuditLog() {
  const [method, setMethod] = useState('all');
  const [range, setRange] = useState(EMPTY_RANGE);
  const [selected, setSelected] = useState(null);
  const list = useServerList(getAuditLogs, { method, from: range.from, to: range.to }, { limit: 25 });

  const columns = [
    { key: 'at', header: 'When', primary: true, accessor: (r) => new Date(r.createdAt).getTime(), render: (r) => formatDateTime(r.createdAt), csv: (r) => formatDateTime(r.createdAt) },
    { key: 'admin', header: 'Admin', accessor: (r) => r.adminEmail || '' },
    { key: 'action', header: 'Action', accessor: (r) => r.action || '', render: (r) => <span className="font-mono text-xs text-ink">{r.action}</span> },
    { key: 'target', header: 'Target', accessor: (r) => r.targetId || '', render: (r) => <span className="tnum break-all text-xs">{r.targetId || '-'}</span> },
    { key: 'details', header: 'Details', accessor: (r) => summary(r.summary), render: (r) => <span className="block max-w-xs truncate text-xs text-ink-3" title={summary(r.summary)}>{summary(r.summary) || '-'}</span> },
  ];

  return (
    <div>
      <PageHeader title="Audit log" description="Every change made from the admin console, kept for one year." />
      <DataTable
        caption="Audit log"
        columns={columns}
        {...list.tableProps}
        rowKey="_id"
        searchPlaceholder="Search action, admin or target id"
        exportName="audit-log"
        onRowClick={setSelected}
        rowActions={(r) => [{ label: 'View details', icon: Eye, onClick: () => setSelected(r) }]}
        emptyIcon={ScrollText}
        emptyTitle="Nothing recorded yet"
        emptyDescription="Admin actions will be listed here."
        filters={
          <>
            <FilterSelect label="Method" value={method} onChange={setMethod}
              options={[{ value: 'all', label: 'All changes' }, ...['POST', 'PUT', 'PATCH', 'DELETE'].map((m) => ({ value: m, label: m }))]} />
            <DateRange value={range} onChange={setRange} label="When" />
          </>
        }
      />
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.action || 'Change'} description={selected ? formatDateTime(selected.createdAt) : ''}>
        {selected && (
          <dl className="text-sm">
            {[
              ['Admin', selected.adminEmail],
              ['Method', selected.method],
              ['Target', selected.targetId],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-2">
                <dt className="text-ink-3">{k}</dt>
                <dd className="min-w-0 break-all text-right text-ink">{v || '-'}</dd>
              </div>
            ))}
            <div className="pt-3">
              <dt className="mb-1 text-ink-3">Details</dt>
              <dd><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-control bg-surface-2 p-3 text-xs text-ink">{JSON.stringify(selected.summary || {}, null, 2)}</pre></dd>
            </div>
          </dl>
        )}
      </Modal>
    </div>
  );
}
