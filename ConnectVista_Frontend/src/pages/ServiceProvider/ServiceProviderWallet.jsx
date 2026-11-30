import { useState, useEffect, useCallback, useMemo, lazy, Suspense, memo } from 'react';
import {
  Wallet, TrendingUp, ArrowUpRight, ArrowDownRight, Landmark, Plus, History, AlertTriangle, Eye, IndianRupee, Download, Pencil,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { walletAPI } from '../../services/walletAPI';
import { settingsAPI } from '../../services/settingsAPI';
import { useSocket } from '../../contexts/SocketContext';
import { useModal } from '../../contexts/ModalContext';
import PaymentGateway from '../../components/PaymentGateway';
import InvoiceDetailModal from '../../components/Billing/InvoiceDetailModal';
import { fmtDateTime, inr2 } from '../../components/Billing/billing';
import { Button, Card, Input, Modal, Skeleton, EmptyState, PageHeader, StatCard, Tabs, Select, Badge } from '../../components/ui';
import { inr, downloadCSV, fmtDate, validateBank } from '../../components/ServiceProvider/providerUtils';

const EarningsAnalytics = lazy(() => import('../../components/ServiceProvider/EarningsAnalytics'));

const CREDIT_TYPES = ['topup', 'online_earning', 'refund'];
const TYPE_LABEL = {
  topup: 'Wallet top-up',
  commission_deduction: 'Platform fee',
  online_earning: 'Online earning',
  payout: 'Payout',
  refund: 'Refund',
};
const PAYOUT = {
  pending: { label: 'Pending review', tone: 'warning' },
  processing: { label: 'Approved, processing', tone: 'brand' },
  completed: { label: 'Paid', tone: 'success' },
  failed: { label: 'Rejected, refunded to earnings', tone: 'danger' },
};
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'earnings', label: 'Earnings analytics' },
];
const EMPTY_WALLET = { walletBalance: 0, pendingEarnings: 0, transactions: [], bankDetails: null };

const TxRow = memo(function TxRow({ tx, onView }) {
  const credit = CREDIT_TYPES.includes(tx.type);
  const Icon = credit ? ArrowUpRight : ArrowDownRight;
  const when = new Date(tx.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <li className="border-t border-line">
    <button type="button" onClick={() => onView(tx)} aria-label={`View transaction: ${tx.description || TYPE_LABEL[tx.type] || tx.type}`} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-surface-2/60 focus-visible:outline-2 focus-visible:outline-brand sm:px-5">
      <span className={`grid size-9 shrink-0 place-items-center rounded-full ${credit ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
        <Icon size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{tx.description || TYPE_LABEL[tx.type] || tx.type}</p>
        <p className="tnum text-xs text-ink-3">{when} · {TYPE_LABEL[tx.type] || tx.type}</p>
      </div>
      <div className="text-right">
        <p className={`tnum text-sm font-semibold ${tx.amount > 0 ? 'text-success' : 'text-danger'}`}>
          {tx.amount > 0 ? '+' : '-'}{inr(Math.abs(tx.amount))}
        </p>
        <p className="tnum text-xs text-ink-3">Bal {inr(tx.balanceAfter)}</p>
      </div>
    </button>
    </li>
  );
});

const BANK_FIELDS = [
  ['accountHolder', 'Account holder name', 'text'],
  ['bankName', 'Bank name', 'text'],
  ['accountNumber', 'Account number', 'text'],
  ['ifscCode', 'IFSC code', 'text'],
];

const ServiceProviderWallet = () => {
  const { markCategoryAsRead } = useSocket();
  const { confirm } = useModal();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState('overview');
  const [wallet, setWallet] = useState(EMPTY_WALLET);
  const [showTopUp, setShowTopUp] = useState(false);
  const [showGateway, setShowGateway] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('');
  const [processing, setProcessing] = useState(false);
  const [txFilter, setTxFilter] = useState('all');
  const [showBank, setShowBank] = useState(false);
  const [bank, setBank] = useState({ accountHolder: '', bankName: '', accountNumber: '', ifscCode: '' });
  const [savingBank, setSavingBank] = useState(false);
  const [payouts, setPayouts] = useState([]);
  const [minPayout, setMinPayout] = useState(500);
  const [bankErrors, setBankErrors] = useState({});
  const [viewTx, setViewTx] = useState(null);
  const [viewInvoice, setViewInvoice] = useState(null);
  const closeTx = useCallback(() => setViewTx(null), []);
  const closeInvoice = useCallback(() => setViewInvoice(null), []);

  // stable close handlers: the Modal re-focuses its first field whenever onClose changes identity
  const closeTopUp = useCallback(() => setShowTopUp(false), []);
  const closeBank = useCallback(() => setShowBank(false), []);

  useEffect(() => { markCategoryAsRead('payment'); }, [markCategoryAsRead]);

  const fetchWallet = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const [res, po] = await Promise.all([
        walletAPI.getWalletDetails(),
        walletAPI.getPayouts().catch(() => null),
      ]);
      if (res.success) setWallet({ ...EMPTY_WALLET, ...res.data });
      if (po?.success) setPayouts(po.data || []);
    } catch (e) {
      setError(true);
      toast.error(e.message || 'Failed to load wallet data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchWallet(); }, [fetchWallet]);

  useEffect(() => {
    settingsAPI.getSettings()
      .then((r) => { const m = Number(r?.data?.global?.minPayoutAmount); if (m > 0) setMinPayout(m); })
      .catch(() => {});
  }, []);

  const handleTopUpInitiate = (e) => {
    e.preventDefault();
    if (!topUpAmount || topUpAmount <= 0) return;
    setShowTopUp(false);
    setShowGateway(true);
  };

  // PaymentGateway already created the order, verified the payment and credited the wallet server-side;
  // here we only close and refresh (calling /wallet/topup again would be rejected: no gateway ids).
  const handlePaymentSuccess = () => {
    toast.success('Wallet topped up successfully!');
    setShowGateway(false);
    setTopUpAmount('');
    fetchWallet();
  };

  const handlePayout = async () => {
    if (!hasBank) {
      toast.error('Add your bank details before requesting a payout.');
      openBank();
      return;
    }
    if (wallet.pendingEarnings < minPayout) {
      toast.error(`The minimum payout is ${inr(minPayout)}.`);
      return;
    }
    const confirmed = await confirm('Request payout', `Request a payout of ${inr2(wallet.pendingEarnings)} to ${wallet.bankDetails.bankName}, account ending ${String(wallet.bankDetails.accountNumber).slice(-4)}?`);
    if (!confirmed) return;
    try {
      setProcessing(true);
      const response = await walletAPI.requestPayout();
      if (response.success) {
        toast.success('Payout request submitted successfully!');
        fetchWallet();
      }
    } catch (e) {
      toast.error(e.message || 'Payout request failed');
    } finally {
      setProcessing(false);
    }
  };

  const openBank = () => {
    setBank({ accountHolder: '', bankName: '', accountNumber: '', ifscCode: '', ...(wallet.bankDetails || {}) });
    setBankErrors({});
    setShowBank(true);
  };

  const saveBank = async (e) => {
    e.preventDefault();
    const errs = validateBank(bank);
    setBankErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      setSavingBank(true);
      const res = await walletAPI.updateBankDetails({ ...bank, ifscCode: bank.ifscCode.toUpperCase() });
      if (res.success) {
        toast.success('Bank details saved');
        setShowBank(false);
        fetchWallet();
      }
    } catch (err) {
      toast.error(err.message || 'Could not save bank details');
    } finally {
      setSavingBank(false);
    }
  };

  const hasBank = !!wallet.bankDetails?.accountNumber;
  const hasPendingPayout = payouts.some((p) => p.status === 'pending' || p.status === 'processing');

  const transactions = useMemo(
    () => (txFilter === 'all' ? wallet.transactions : wallet.transactions.filter((t) => (txFilter === 'credit' ? CREDIT_TYPES.includes(t.type) : !CREDIT_TYPES.includes(t.type)))),
    [wallet.transactions, txFilter]
  );

  const exportTx = () => {
    const rows = [['Date', 'Type', 'Description', 'Amount (INR)', 'Balance after (INR)']];
    transactions.forEach((t) => rows.push([fmtDate(t.createdAt), TYPE_LABEL[t.type] || t.type, t.description || '', t.amount, t.balanceAfter]));
    downloadCSV('wallet_transactions.csv', rows);
  };

  const low = wallet.walletBalance < 100;

  if (error && !loading) {
    return (
      <>
        <PageHeader title="Wallet & earnings" />
        <EmptyState icon={AlertTriangle} title="Wallet could not be loaded" description="Check your connection and try again." action={<Button onClick={fetchWallet}>Retry</Button>} />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title="Wallet & earnings"
        description="Your prepaid balance, online earnings and payouts."
        actions={<Button iconLeft={<Plus size={18} />} onClick={() => setShowTopUp(true)}>Top up wallet</Button>}
      />

      <Tabs tabs={TABS} value={tab} onChange={setTab} aria-label="Wallet sections" className="mb-6" />

      {tab === 'earnings' ? (
        <Suspense fallback={<Skeleton className="h-96 w-full" />}><EarningsAnalytics /></Suspense>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <StatCard
              loading={loading}
              label="Prepaid wallet balance"
              value={inr(wallet.walletBalance)}
              icon={Wallet}
              hint={low ? 'Low balance: cash jobs need at least ₹100' : 'Covers platform fees on cash payments'}
            />
            <StatCard loading={loading} label="Pending online earnings" value={inr(wallet.pendingEarnings)} icon={TrendingUp} hint="Paid out to your bank account" />
            <Card className="flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-ink-2">Payout</p>
                <span className="grid size-9 place-items-center rounded-control bg-brand-soft text-brand"><Landmark size={18} aria-hidden="true" /></span>
              </div>
              {loading ? <Skeleton className="h-10 w-full" /> : hasBank ? (
                <div className="min-w-0 text-sm">
                  <p className="truncate font-semibold text-ink">{wallet.bankDetails.bankName}</p>
                  <p className="tnum text-ink-3">Account ending {String(wallet.bankDetails.accountNumber).slice(-4)}</p>
                </div>
              ) : (
                <p className="text-sm text-ink-3">Add your bank account to receive payouts.</p>
              )}
              {!loading && (
                <p className="text-xs text-ink-3">
                  {hasPendingPayout ? 'A payout is being processed. New earnings can be requested after it is settled.' : wallet.pendingEarnings > 0 && wallet.pendingEarnings < minPayout ? `Minimum payout is ${inr(minPayout)}. ${inr(minPayout - wallet.pendingEarnings)} more to go.` : `Minimum payout is ${inr(minPayout)}.`}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={handlePayout} loading={processing} disabled={loading || wallet.pendingEarnings <= 0 || (hasBank && wallet.pendingEarnings < minPayout)}>Request payout</Button>
                <Button size="sm" variant="secondary" iconLeft={<Pencil size={14} />} onClick={openBank} disabled={loading}>{hasBank ? 'Edit bank' : 'Add bank'}</Button>
              </div>
            </Card>
          </div>

          <Card padding="none" className="overflow-hidden">
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <h2 className="flex items-center gap-2 text-h3 font-semibold text-ink"><History size={20} className="text-brand" aria-hidden="true" /> Transactions</h2>
              <div className="flex items-center gap-2">
                <Select aria-label="Filter transactions" value={txFilter} onChange={(e) => setTxFilter(e.target.value)} wrapperClassName="w-36" className="h-9! text-sm">
                  <option value="all">All</option>
                  <option value="credit">Money in</option>
                  <option value="debit">Money out</option>
                </Select>
                <Button size="sm" variant="secondary" iconLeft={<Download size={15} />} onClick={exportTx} disabled={!transactions.length}>CSV</Button>
              </div>
            </div>
            {loading ? (
              <div className="flex flex-col gap-3 p-5 pt-0" aria-busy="true">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : transactions.length === 0 ? (
              <div className="p-4 pt-0 sm:p-5 sm:pt-0">
                <EmptyState icon={History} title="No transactions yet" description="Top-ups, earnings and fees will be listed here." />
              </div>
            ) : (
              <>
                <ul>{transactions.map((tx) => <TxRow key={tx._id} tx={tx} onView={setViewTx} />)}</ul>
                <p className="border-t border-line px-5 py-3 text-xs text-ink-3">Showing your latest 50 transactions.</p>
              </>
            )}
          </Card>

          <Card padding="none" className="overflow-hidden">
            <h2 className="flex items-center gap-2 p-4 text-h3 font-semibold text-ink sm:p-5"><Landmark size={20} className="text-brand" aria-hidden="true" /> Payout requests</h2>
            {loading ? null : payouts.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-ink-3">No payout requests yet. Request one once your pending earnings reach the minimum payout.</p>
            ) : (
              <ul>
                {payouts.map((p) => {
                  const st = PAYOUT[p.status] || { label: p.status, tone: 'neutral' };
                  return (
                    <li key={p._id} className="flex flex-col gap-1 border-t border-line px-4 py-3.5 sm:px-5">
                      <div className="flex items-center justify-between gap-3">
                        <p className="tnum text-sm font-semibold text-ink">{inr2(p.amount)}</p>
                        <Badge tone={st.tone} dot>{st.label}</Badge>
                      </div>
                      <p className="tnum text-xs text-ink-3">
                        Requested {fmtDateTime(p.createdAt)}{p.bankDetails?.bankName ? ` · ${p.bankDetails.bankName} ····${p.bankDetails.accountLast4}` : ''}
                      </p>
                      {p.status === 'completed' && p.transactionReference && <p className="text-xs text-ink-2">Reference: <span className="tnum select-all">{p.transactionReference}</span></p>}
                      {p.remarks && <p className="break-words text-xs text-ink-2">{p.status === 'failed' ? 'Reason' : 'Note'}: {p.remarks}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <p className="flex flex-wrap items-center gap-2 text-sm text-ink-3">
            <Badge tone="brand">Platform fee</Badge> is charged on every completed job (each invoice shows the exact amount). Online earnings are settled to your bank account.
          </p>
        </div>
      )}

      <Modal
        open={showTopUp}
        onClose={closeTopUp}
        title="Top up wallet"
        description="Add prepaid balance to cover platform fees on cash jobs."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeTopUp}>Not now</Button>
            <Button type="submit" form="topup-form" disabled={processing || !topUpAmount}>Continue to payment</Button>
          </>
        }
      >
        <form id="topup-form" onSubmit={handleTopUpInitiate} className="flex flex-col gap-4">
          <Input
            type="number"
            inputMode="numeric"
            label="Amount (INR)"
            placeholder="500"
            min="1"
            max="100000"
            value={topUpAmount}
            onChange={(e) => setTopUpAmount(e.target.value)}
            iconLeft={<IndianRupee size={16} />}
            required
          />
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Quick amounts">
            {[100, 500, 1000].map((amt) => (
              <Button key={amt} type="button" size="sm" variant={topUpAmount === String(amt) ? 'soft' : 'secondary'} onClick={() => setTopUpAmount(String(amt))}>
                ₹{amt.toLocaleString('en-IN')}
              </Button>
            ))}
          </div>
        </form>
      </Modal>

      <Modal
        open={showBank}
        onClose={closeBank}
        title="Bank details"
        description="Payouts are sent to this account."
        footer={
          <>
            <Button variant="ghost" onClick={closeBank}>Cancel</Button>
            <Button type="submit" form="bank-form" loading={savingBank}>Save details</Button>
          </>
        }
      >
        <form id="bank-form" onSubmit={saveBank} className="flex flex-col gap-4">
          {BANK_FIELDS.map(([key, label, type]) => (
            <Input
              key={key}
              type={type}
              label={label}
              required
              autoComplete="off"
              value={bank[key]}
              error={bankErrors[key]}
              inputMode={key === 'accountNumber' ? 'numeric' : undefined}
              onChange={(e) => { setBank((b) => ({ ...b, [key]: e.target.value })); setBankErrors((er) => ({ ...er, [key]: undefined })); }}
              {...(key === 'ifscCode' ? { maxLength: 11, className: 'uppercase' } : {})}
            />
          ))}
        </form>
      </Modal>

      <Modal
        open={Boolean(viewTx)}
        onClose={closeTx}
        title="Transaction"
        description={viewTx ? fmtDateTime(viewTx.createdAt) : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeTx}>Close</Button>
            {viewTx?.invoiceId && (
              <Button variant="secondary" iconLeft={<Eye size={15} aria-hidden="true" />} onClick={() => { setViewInvoice({ _id: String(viewTx.invoiceId), invoiceNumber: 'details' }); setViewTx(null); }}>View invoice</Button>
            )}
          </>
        }
      >
        {viewTx && (
          <dl className="flex flex-col gap-2.5 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-ink-3">Type</dt><dd className="text-ink">{TYPE_LABEL[viewTx.type] || viewTx.type}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-3">Amount</dt><dd className={`tnum font-semibold ${viewTx.amount > 0 ? 'text-success' : 'text-danger'}`}>{viewTx.amount > 0 ? '+' : '-'}{inr2(Math.abs(viewTx.amount))}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-3">Balance after</dt><dd className="tnum text-ink">{inr2(viewTx.balanceAfter)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-ink-3">Status</dt><dd className="capitalize text-ink">{viewTx.status || 'success'}</dd></div>
            {viewTx.description && <div className="flex justify-between gap-4"><dt className="shrink-0 text-ink-3">Description</dt><dd className="break-words text-right text-ink">{viewTx.description}</dd></div>}
            <div className="flex justify-between gap-4"><dt className="text-ink-3">Reference</dt><dd className="tnum select-all text-xs text-ink-2">{String(viewTx._id).slice(-10).toUpperCase()}</dd></div>
          </dl>
        )}
      </Modal>

      <InvoiceDetailModal invoice={viewInvoice} role="provider" onClose={closeInvoice} />

      {showGateway && (
        <PaymentGateway
          amount={parseFloat(topUpAmount)}
          plan="Wallet Top-up"
          duration="Instant Credit"
          onSuccess={handlePaymentSuccess}
          onClose={() => setShowGateway(false)}
        />
      )}
    </div>
  );
};

export default ServiceProviderWallet;
