import SEO from "../../components/SEO";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, CreditCard, Download, Eye, FileText, Search } from "lucide-react";
import toast from "react-hot-toast";
import { invoiceAPI } from "../../services/invoiceAPI";
import { payInvoice } from "../../services/invoicePayment";
import { useAuth } from "../../contexts/AuthContext";
import { generateInvoicePDF } from "../../utils/invoicePDF";
import { Badge, Button, EmptyState, Input, PageHeader, Skeleton, StatCard, Tabs } from "../../components/ui";
import { useDebouncedValue } from "../../components/User/hooks";
import { inr } from "../../components/User/bookingStatus";
import InvoiceDetailModal from "../../components/Billing/InvoiceDetailModal";

const TABS = [
  { id: "all", label: "All" },
  { id: "online", label: "Online" },
  { id: "cash", label: "Cash" },
];
const PAY_TONE = { paid: "success", pending: "warning", failed: "danger", refunded: "neutral" };
const needsPayment = (inv) => inv.paymentMethod === "online" && inv.paymentStatus === "pending";
const fmt = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const UserInvoices = () => {
  const [state, setState] = useState({ status: "loading", items: [] });
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search, 250).trim().toLowerCase();
  const [downloading, setDownloading] = useState(null);
  const [paying, setPaying] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [detailVersion, setDetailVersion] = useState(0);
  const { user } = useAuth();

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setState((s) => ({ ...s, status: "loading" }));
    try {
      const res = await invoiceAPI.getSeekerInvoices();
      setState({ status: res.success ? "ready" : "error", items: res.success ? res.data || [] : [] });
    } catch {
      setState({ status: "error", items: [] });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const visible = useMemo(
    () =>
      state.items.filter((inv) => {
        if (filter !== "all" && inv.paymentMethod !== filter) return false;
        if (!q) return true;
        return `${inv.invoiceNumber} ${inv.providerId?.businessName || inv.providerId?.name || ""} ${inv.bookingId?.serviceId?.name || ""}`.toLowerCase().includes(q);
      }),
    [state.items, filter, q]
  );
  const total = useMemo(() => state.items.filter((i) => i.paymentStatus === "paid").reduce((s, i) => s + (i.grandTotal || 0), 0), [state.items]);
  const dueCount = useMemo(() => state.items.filter(needsPayment).length, [state.items]);

  const pay = async (invoice) => {
    if (paying) return;
    setPaying(invoice._id);
    try {
      const result = await payInvoice(invoice, user || {});
      if (result.status === "cancelled") toast("Payment cancelled. You can pay any time from here.");
      else if (result.status === "settled") { toast.success("Nothing left to pay. This invoice is settled."); await load({ silent: true }); }
      else { toast.success("Payment successful. Thank you!"); await load({ silent: true }); }
      setDetailVersion((v) => v + 1);
    } catch (e) {
      const msg = e.response?.data?.message || e.message || "Payment failed";
      toast.error(msg);
      // "already paid" / "not pending" responses mean the list is stale
      if (/already|not pending/i.test(msg)) await load({ silent: true });
    } finally {
      setPaying(null);
    }
  };

  const download = async (invoice) => {
    setDownloading(invoice._id);
    const id = toast.loading(`Preparing ${invoice.invoiceNumber}...`);
    try {
      // the list row lacks party contact details; the detail endpoint has everything (fall back to the row)
      let full = invoice;
      try { const res = await invoiceAPI.getInvoice(invoice._id); if (res.success) full = res.data; } catch { /* use the list row */ }
      await generateInvoicePDF(full);
      toast.success("Invoice downloaded", { id });
    } catch (e) {
      console.error("PDF Error:", e);
      toast.error("Could not generate the PDF", { id });
    } finally {
      setDownloading(null);
    }
  };

  const payBtn = (invoice) =>
    needsPayment(invoice) && (
      <Button size="sm" loading={paying === invoice._id} disabled={!!paying && paying !== invoice._id} onClick={() => pay(invoice)} iconLeft={<CreditCard size={15} aria-hidden="true" />} aria-label={`Pay invoice ${invoice.invoiceNumber} now`}>
        Pay now
      </Button>
    );

  const viewBtn = (invoice) => (
    <Button size="sm" variant="ghost" onClick={() => setViewing(invoice)} iconLeft={<Eye size={15} aria-hidden="true" />} aria-label={`View details of invoice ${invoice.invoiceNumber}`}>
      View
    </Button>
  );

  const downloadBtn = (invoice) => (
    <Button size="sm" variant="secondary" loading={downloading === invoice._id} onClick={() => download(invoice)} iconLeft={<Download size={15} aria-hidden="true" />} aria-label={`Download invoice ${invoice.invoiceNumber}`}>
      PDF
    </Button>
  );

  return (
    <div className="container-page max-w-5xl py-6 sm:py-10">
      <SEO title="Invoices" noindex />
      <PageHeader title="Invoices" description="Receipts for your completed services. Pay online invoices right here." />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:max-w-md">
        <StatCard label="Invoices" value={state.items.length} loading={state.status === "loading"} />
        <StatCard label={dueCount ? `Total paid (${dueCount} due)` : "Total paid"} value={inr(total)} loading={state.status === "loading"} />
      </div>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs variant="pill" tabs={TABS} value={filter} onChange={setFilter} aria-label="Payment method" />
        <Input aria-label="Search invoices" type="search" wrapperClassName="sm:w-72" placeholder="Search invoice or provider" value={search} onChange={(e) => setSearch(e.target.value)} iconLeft={<Search size={17} aria-hidden="true" />} />
      </div>

      {state.status === "loading" && (
        <div className="space-y-3" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full !rounded-card" />)}</div>
      )}
      {state.status === "error" && (
        <EmptyState icon={AlertCircle} title="Could not load invoices" description="Check your connection and try again." action={<Button onClick={() => load()}>Retry</Button>} />
      )}
      {state.status === "ready" && visible.length === 0 && (
        <EmptyState
          icon={FileText}
          title={state.items.length ? "No invoices match" : "No invoices yet"}
          description={state.items.length ? "Try another filter or search." : "An invoice appears here once a provider completes your service."}
          action={!state.items.length && <Button as={Link} to="/user/bookings" variant="secondary">View bookings</Button>}
        />
      )}

      {state.status === "ready" && visible.length > 0 && (
        <>
          {/* Cards on small screens */}
          <ul className="space-y-3 md:hidden">
            {visible.map((inv) => (
              <li key={inv._id} className="rounded-card border border-line bg-surface p-4 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-semibold text-ink">{inv.providerId?.businessName || inv.providerId?.name}</p>
                    <p className="truncate text-sm text-ink-2">{inv.bookingId?.serviceId?.name || "Service"}</p>
                  </div>
                  <p className="tnum font-display text-lg font-semibold text-ink">{inr(inv.grandTotal)}</p>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                  <span className="tnum">{inv.invoiceNumber}</span><span aria-hidden="true">·</span><time dateTime={inv.createdAt}>{fmt(inv.createdAt)}</time>
                  <Badge tone={inv.paymentMethod === "online" ? "brand" : "neutral"} className="ml-auto capitalize">{inv.paymentMethod}</Badge>
                  <Badge tone={PAY_TONE[inv.paymentStatus] || "neutral"} dot className="capitalize">{inv.paymentStatus === "pending" ? "Unpaid" : inv.paymentStatus}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap justify-end gap-2">{viewBtn(inv)}{payBtn(inv)}{downloadBtn(inv)}</div>
              </li>
            ))}
          </ul>

          {/* Table from md */}
          <div className="hidden overflow-hidden rounded-card border border-line bg-surface shadow-xs md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Your invoices</caption>
              <thead className="bg-surface-2 text-left text-xs text-ink-3">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Invoice</th>
                  <th scope="col" className="px-4 py-3 font-medium">Provider</th>
                  <th scope="col" className="px-4 py-3 font-medium">Date</th>
                  <th scope="col" className="px-4 py-3 font-medium">Method</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Total</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((inv) => (
                  <tr key={inv._id} className="hover:bg-surface-2/60">
                    <td className="tnum whitespace-nowrap px-4 py-3 text-ink-2">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3"><span className="block font-medium text-ink">{inv.providerId?.businessName || inv.providerId?.name}</span><span className="text-ink-3">{inv.bookingId?.serviceId?.name || "Service"}</span></td>
                    <td className="tnum whitespace-nowrap px-4 py-3 text-ink-2">{fmt(inv.createdAt)}</td>
                    <td className="px-4 py-3"><Badge tone={inv.paymentMethod === "online" ? "brand" : "neutral"} className="capitalize">{inv.paymentMethod}</Badge></td>
                    <td className="px-4 py-3"><Badge tone={PAY_TONE[inv.paymentStatus] || "neutral"} dot className="capitalize">{inv.paymentStatus === "pending" ? "Unpaid" : inv.paymentStatus}</Badge></td>
                    <td className="tnum px-4 py-3 text-right font-semibold text-ink">{inr(inv.grandTotal)}</td>
                    <td className="px-4 py-3"><div className="flex justify-end gap-2">{viewBtn(inv)}{payBtn(inv)}{downloadBtn(inv)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <InvoiceDetailModal invoice={viewing} role="seeker" onClose={() => setViewing(null)} onPay={pay} paying={viewing && paying === viewing._id} version={detailVersion} />
    </div>
  );
};

export default UserInvoices;
