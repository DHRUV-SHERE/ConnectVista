import { useState } from 'react';
import { ScrollText } from 'lucide-react';
import { PageHeader } from '../components/ui';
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
    </div>
  );
}
