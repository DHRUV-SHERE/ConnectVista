import { useState, useEffect, useMemo, useCallback, memo } from 'react';
import { Search, Download, Eye, Receipt, AlertTriangle, IndianRupee, FileText } from 'lucide-react';
import toast from 'react-hot-toast';
import { invoiceAPI } from '../../services/invoiceAPI';
import { useSocket } from '../../contexts/SocketContext';
import { Button, Card, Badge, Tabs, Skeleton, EmptyState, PageHeader, StatCard } from '../../components/ui';
import InvoiceDetailModal from '../../components/Billing/InvoiceDetailModal';
import { inr, fmtDate, downloadCSV } from '../../components/ServiceProvider/providerUtils';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'online', label: 'Online' },
  { id: 'cash', label: 'Cash' },
];

const Method = ({ m }) => <Badge tone={m === 'online' ? 'brand' : 'neutral'}>{m === 'online' ? 'Online' : 'Cash'}</Badge>;

const isAwaiting = (inv) => inv.paymentMethod === 'online' && inv.paymentStatus !== 'paid';
const PayState = ({ inv }) => (isAwaiting(inv)
  ? <Badge tone="warning" dot>Awaiting seeker payment</Badge>
  : <Badge tone="success" dot>Paid</Badge>);

const Row = memo(function Row({ inv, onDownload, onView, busy }) {
  return (
    <tr className="border-t border-line hover:bg-surface-2/60">
      <td className="tnum py-3.5 pl-5 pr-3 font-medium text-ink">{inv.invoiceNumber}</td>
      <td className="px-3 py-3.5 text-ink">{inv.seekerId?.name || 'Customer'}</td>
      <td className="tnum px-3 py-3.5 text-ink-2">{fmtDate(inv.createdAt)}</td>
      <td className="px-3 py-3.5"><div className="flex flex-wrap gap-1.5"><Method m={inv.paymentMethod} /><PayState inv={inv} /></div></td>
      <td className="tnum px-3 py-3.5 text-right font-semibold text-ink">{inr(inv.grandTotal)}</td>
      <td className="py-3.5 pl-3 pr-5 text-right">
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" iconLeft={<Eye size={15} />} onClick={() => onView(inv)} aria-label={`View details of invoice ${inv.invoiceNumber}`}>View</Button>
          <Button size="sm" variant="secondary" loading={busy} iconLeft={<Download size={15} />} onClick={() => onDownload(inv)}>PDF</Button>
        </div>
      </td>
    </tr>
  );
});

const InvoiceCard = memo(function InvoiceCard({ inv, onDownload, onView, busy }) {
  return (
    <li>
      <Card padding="sm" className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{inv.seekerId?.name || 'Customer'}</p>
            <p className="tnum text-sm text-ink-3">{inv.invoiceNumber} · {fmtDate(inv.createdAt)}</p>
          </div>
          <div className="flex flex-col items-end gap-1"><Method m={inv.paymentMethod} /><PayState inv={inv} /></div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="tnum font-display text-xl font-semibold text-ink">{inr(inv.grandTotal)}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" iconLeft={<Eye size={15} />} onClick={() => onView(inv)} aria-label={`View details of invoice ${inv.invoiceNumber}`}>View</Button>
            <Button size="sm" variant="secondary" loading={busy} iconLeft={<Download size={15} />} onClick={() => onDownload(inv)}>PDF</Button>
          </div>
        </div>
      </Card>
    </li>
  );
});

const ServiceProviderInvoices = () => {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [viewing, setViewing] = useState(null);
  const { subscribe } = useSocket();

  const fetchInvoices = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const response = await invoiceAPI.getProviderInvoices();
      if (response.success) setInvoices(response.data);
    } catch {
      setError(true);
      toast.error('Failed to load invoices');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchInvoices(); }, [fetchInvoices]);

  // quiet refresh (no skeleton) used for live payment status
  const silentRefresh = useCallback(async () => {
    try {
      const response = await invoiceAPI.getProviderInvoices();
      if (response.success) setInvoices(response.data);
    } catch { /* keep the current list */ }
  }, []);

  const hasAwaiting = useMemo(() => invoices.some(isAwaiting), [invoices]);

  useEffect(() => {
    if (!hasAwaiting) return undefined;
    const timer = setInterval(silentRefresh, 20000);
    const off = subscribe('notification:new', (n) => { if (n?.category === 'payment') silentRefresh(); });
    return () => { clearInterval(timer); off(); };
  }, [hasAwaiting, silentRefresh, subscribe]);

  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput.trim().toLowerCase()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const filtered = useMemo(
    () => invoices.filter((inv) =>
      (filter === 'all' || inv.paymentMethod === filter) &&
      (!query || inv.invoiceNumber?.toLowerCase().includes(query) || inv.seekerId?.name?.toLowerCase().includes(query))),
    [invoices, filter, query]
  );

  const total = useMemo(() => filtered.reduce((s, i) => s + (Number(i.grandTotal) || 0), 0), [filtered]);
  const counts = useMemo(() => ({
    all: invoices.length,
    online: invoices.filter((i) => i.paymentMethod === 'online').length,
    cash: invoices.filter((i) => i.paymentMethod === 'cash').length,
  }), [invoices]);
  const tabs = useMemo(() => FILTERS.map((f) => ({ ...f, count: counts[f.id] })), [counts]);

  const downloadInvoice = useCallback(async (invoice) => {
    setBusyId(invoice._id);
    const toastId = toast.loading(`Generating PDF for ${invoice.invoiceNumber}...`);
    try {
      // jsPDF is only fetched when a PDF is actually requested
      const { generateInvoicePDF } = await import('../../utils/invoicePDF');
      // the list row has no provider/customer contact details; use the detail endpoint (fall back to the row)
      let full = invoice;
      try { const res = await invoiceAPI.getInvoice(invoice._id); if (res.success) full = res.data; } catch { /* use the list row */ }
      await generateInvoicePDF(full);
      toast.success('Invoice downloaded successfully', { id: toastId });
    } catch (e) {
      console.error('PDF Error:', e);
      toast.error('Failed to generate PDF', { id: toastId });
    } finally {
      setBusyId(null);
    }
  }, []);

  const exportCsv = () => {
    const rows = [['Invoice', 'Customer', 'Date', 'Payment', 'Status', 'Total (INR)']];
    filtered.forEach((i) => rows.push([i.invoiceNumber, i.seekerId?.name || 'Customer', fmtDate(i.createdAt), i.paymentMethod, isAwaiting(i) ? 'awaiting payment' : 'paid', i.grandTotal]));
    downloadCSV('invoices.csv', rows);
  };

  return (
    <div>
      <PageHeader
        title="Invoices"
        description="Receipts for completed jobs. Download a PDF to share with customers."
        actions={<Button variant="secondary" iconLeft={<Download size={16} />} onClick={exportCsv} disabled={!filtered.length}>Export CSV</Button>}
      />

      <div className="mb-5 grid grid-cols-2 gap-4">
        <StatCard loading={loading} label="Invoices" value={filtered.length} icon={FileText} />
        <StatCard loading={loading} label="Total billed" value={inr(total)} icon={IndianRupee} />
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs variant="pill" tabs={tabs} value={filter} onChange={setFilter} aria-label="Payment method" />
        <div className="relative sm:w-72">
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            type="search"
            aria-label="Search invoices"
            placeholder="Invoice number or customer"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="h-10 w-full rounded-control border border-line-strong bg-surface pl-9 pr-3 text-sm text-ink hover:border-ink-3 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col gap-3" aria-busy="true">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : error ? (
        <EmptyState icon={AlertTriangle} title="Invoices could not be loaded" description="Check your connection and try again." action={<Button onClick={fetchInvoices}>Retry</Button>} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={invoices.length ? 'No invoices match' : 'No invoices yet'}
          description={invoices.length ? 'Try another search or payment filter.' : 'Receipts appear here once you complete jobs.'}
          action={invoices.length ? <Button variant="secondary" onClick={() => { setSearchInput(''); setFilter('all'); }}>Clear filters</Button> : undefined}
        />
      ) : (
        <>
          <Card padding="none" className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2 text-xs font-semibold text-ink-3">
                <tr>
                  <th scope="col" className="py-2.5 pl-5 pr-3">Invoice</th>
                  <th scope="col" className="px-3 py-2.5">Customer</th>
                  <th scope="col" className="px-3 py-2.5">Date</th>
                  <th scope="col" className="px-3 py-2.5">Payment</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Total</th>
                  <th scope="col" className="py-2.5 pl-3 pr-5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>{filtered.map((inv) => <Row key={inv._id} inv={inv} onDownload={downloadInvoice} onView={setViewing} busy={busyId === inv._id} />)}</tbody>
            </table>
          </Card>
          <ul className="flex flex-col gap-3 md:hidden">
            {filtered.map((inv) => <InvoiceCard key={inv._id} inv={inv} onDownload={downloadInvoice} onView={setViewing} busy={busyId === inv._id} />)}
          </ul>
        </>
      )}

      <InvoiceDetailModal invoice={viewing} role="provider" onClose={() => setViewing(null)} />
    </div>
  );
};

export default ServiceProviderInvoices;
