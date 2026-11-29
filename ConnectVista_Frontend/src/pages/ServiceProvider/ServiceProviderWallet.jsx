import { useState, useEffect, useCallback, useMemo, lazy, Suspense, memo } from 'react';
import {
  Wallet, TrendingUp, ArrowUpRight, ArrowDownRight, Landmark, Plus, History, AlertTriangle, IndianRupee, Download, Pencil,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { walletAPI } from '../../services/walletAPI';
import { useSocket } from '../../contexts/SocketContext';
import { useModal } from '../../contexts/ModalContext';
import PaymentGateway from '../../components/PaymentGateway';
import { Button, Card, Input, Modal, Skeleton, EmptyState, PageHeader, StatCard, Tabs, Select, Badge } from '../../components/ui';
import { inr, downloadCSV, fmtDate } from '../../components/ServiceProvider/providerUtils';

const EarningsAnalytics = lazy(() => import('../../components/ServiceProvider/EarningsAnalytics'));

const CREDIT_TYPES = ['topup', 'online_earning', 'refund'];
const TYPE_LABEL = {
  topup: 'Wallet top-up',
  commission_deduction: 'Platform fee',
  online_earning: 'Online earning',
  payout: 'Payout',
  refund: 'Refund',
};
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'earnings', label: 'Earnings analytics' },
];
const EMPTY_WALLET = { walletBalance: 0, pendingEarnings: 0, transactions: [], bankDetails: null };

const TxRow = memo(function TxRow({ tx }) {
  const credit = CREDIT_TYPES.includes(tx.type);
  const Icon = credit ? ArrowUpRight : ArrowDownRight;
  const when = new Date(tx.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <li className="flex items-center gap-3 border-t border-line px-4 py-3.5 sm:px-5">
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

  // stable close handlers: the Modal re-focuses its first field whenever onClose changes identity
  const closeTopUp = useCallback(() => setShowTopUp(false), []);
  const closeBank = useCallback(() => setShowBank(false), []);

  useEffect(() => { markCategoryAsRead('payment'); }, [markCategoryAsRead]);

  const fetchWallet = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const res = await walletAPI.getWalletDetails();
      if (res.success) setWallet({ ...EMPTY_WALLET, ...res.data });
    } catch (e) {
      setError(true);
      toast.error(e.message || 'Failed to load wallet data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchWallet(); }, [fetchWallet]);

  const handleTopUpInitiate = (e) => {
    e.preventDefault();
    if (!topUpAmount || topUpAmount <= 0) return;
    setShowTopUp(false);
    setShowGateway(true);
  };

  const handlePaymentSuccess = async () => {
    try {
      setProcessing(true);
      const response = await walletAPI.topUpWallet(topUpAmount);
      if (response.success) {
        toast.success('Wallet topped up successfully!');
        setShowGateway(false);
        setTopUpAmount('');
        fetchWallet();
      }
    } catch (e) {
      toast.error(e.message || 'Top-up recording failed');
    } finally {
      setProcessing(false);
    }
  };

  const handlePayout = async () => {
    if (wallet.pendingEarnings <= 0) {
      toast.error('No earnings available for payout');
      return;
    }
    const confirmed = await confirm('Request Payout', `Are you sure you want to request a payout for ₹${wallet.pendingEarnings}?`);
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
    setShowBank(true);
  };

  const saveBank = async (e) => {
    e.preventDefault();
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

  const transactions = useMemo(
    () => (txFilter === 'all' ? wallet.transactions : wallet.transactions.filter((t) => (txFilter === 'credit' ? CREDIT_TYPES.includes(t.type) : !CREDIT_TYPES.includes(t.type)))),
    [wallet.transactions, txFilter]
  );

  const exportTx = () => {
    const rows = [['Date', 'Type', 'Description', 'Amount (INR)', 'Balance after (INR)']];
    transactions.forEach((t) => rows.push([fmtDate(t.createdAt), TYPE_LABEL[t.type] || t.type, t.description || '', t.amount, t.balanceAfter]));
    downloadCSV('wallet_transactions.csv', rows);
  };

  const hasBank = !!wallet.bankDetails?.accountNumber;
  const low = wallet.walletBalance < 100;

  if (error && !loading) {
    return (
      <>
        <PageHeader title="Wallet and earnings" />
        <EmptyState icon={AlertTriangle} title="Wallet could not be loaded" description="Check your connection and try again." action={<Button onClick={fetchWallet}>Retry</Button>} />
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title="Wallet and earnings"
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
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={handlePayout} loading={processing} disabled={loading || wallet.pendingEarnings <= 0}>Request payout</Button>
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
                <ul>{transactions.map((tx) => <TxRow key={tx._id} tx={tx} />)}</ul>
                <p className="border-t border-line px-5 py-3 text-xs text-ink-3">Showing your latest 50 transactions.</p>
              </>
            )}
          </Card>

          <p className="flex flex-wrap items-center gap-2 text-sm text-ink-3">
            <Badge tone="brand">2% platform fee</Badge> is charged on every completed job. Online earnings are settled to your bank account.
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
              onChange={(e) => setBank((b) => ({ ...b, [key]: e.target.value }))}
              {...(key === 'ifscCode' ? { maxLength: 11, className: 'uppercase' } : {})}
            />
          ))}
        </form>
      </Modal>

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
