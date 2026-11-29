import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Plus, IndianRupee, Trash2, Wallet, CreditCard, CheckCircle, Download, Hourglass, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { invoiceAPI } from '../../services/invoiceAPI';
import { useSocket } from '../../contexts/SocketContext';
import { Button, Input, Modal, cx } from '../ui';
import { inr } from './providerUtils';

const InvoiceBuilder = ({ booking, walletBalance, onClose, onSuccess }) => {
  const [items, setItems] = useState([{ description: '', amount: '' }]);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generatedInvoice, setGeneratedInvoice] = useState(null);
  const { subscribe } = useSocket();
  const [checking, setChecking] = useState(false);

  const awaitingPayment = Boolean(generatedInvoice && generatedInvoice.paymentMethod === 'online' && generatedInvoice.paymentStatus !== 'paid');
  const invoiceId = generatedInvoice?._id;

  // Re-read the invoice; flips the modal to "paid" once the seeker has paid via Razorpay.
  const refreshInvoice = useCallback(async (manual = false) => {
    if (!invoiceId) return;
    if (manual) setChecking(true);
    try {
      const res = await invoiceAPI.getProviderInvoices();
      const fresh = res?.success ? (res.data || []).find((i) => i._id === invoiceId) : null;
      if (fresh && fresh.paymentStatus === 'paid') {
        setGeneratedInvoice(fresh);
        toast.success('Payment received. Job completed.');
      } else if (manual) {
        toast('Still waiting for the customer to pay');
      }
    } catch {
      if (manual) toast.error('Could not check payment status');
    } finally {
      if (manual) setChecking(false);
    }
  }, [invoiceId]);

  // Live status: poll every 20s while waiting, plus refresh on any payment notification.
  useEffect(() => {
    if (!awaitingPayment) return undefined;
    const timer = setInterval(() => refreshInvoice(false), 20000);
    const off = subscribe('notification:new', (n) => {
      if (n?.category === 'payment') refreshInvoice(false);
    });
    return () => { clearInterval(timer); off(); };
  }, [awaitingPayment, refreshInvoice, subscribe]);

  const visitingCharge = booking.visitingCharge || 0;

  const totals = useMemo(() => {
    const subTotal = items.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
    const grandTotal = subTotal + visitingCharge;
    const platformFee = grandTotal * 0.02;
    return { subTotal, grandTotal, platformFee };
  }, [items, visitingCharge]);

  const handleAddItem = () => setItems([...items, { description: '', amount: '' }]);
  const handleRemoveItem = (index) => { if (items.length > 1) setItems(items.filter((_, i) => i !== index)); };
  const handleItemChange = (index, field, value) => {
    setItems(items.map((it, i) => (i === index ? { ...it, [field]: value } : it)));
  };

  const isCashDisabled = walletBalance < 100 || walletBalance < totals.platformFee;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validItems = items.filter((item) => item.description.trim() && item.amount > 0);
    if (validItems.length === 0) {
      toast.error('Please add at least one service item');
      return;
    }
    if (paymentMethod === 'cash' && isCashDisabled) {
      toast.error('Insufficient wallet balance to accept cash payment');
      return;
    }
    try {
      setIsSubmitting(true);
      const response = await invoiceAPI.generateInvoice({ bookingId: booking._id, items: validItems, paymentMethod });
      if (response.success) {
        setGeneratedInvoice(response.data);
        toast.success(paymentMethod === 'online' ? 'Invoice sent to the customer for payment.' : 'Service completed successfully!');
      }
    } catch (error) {
      toast.error(error.message || 'Failed to generate invoice');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownload = async () => {
    if (!generatedInvoice) return;
    try {
      const { generateInvoicePDF } = await import('../../utils/invoicePDF'); // jsPDF loads on demand
      await generateInvoicePDF(generatedInvoice);
    } catch {
      toast.error('Failed to generate PDF');
    }
  };

  const handleFinalClose = () => {
    onSuccess(generatedInvoice);
    onClose();
  };

  const isForm = !generatedInvoice;
  const isDone = Boolean(generatedInvoice) && !awaitingPayment;

  // Modal re-focuses its first field when onClose changes identity, so hand it a stable function.
  const closeRef = useRef(() => {});
  const stableClose = useCallback(() => closeRef.current(), []);

  const modalProps = awaitingPayment
    ? { title: 'Awaiting seeker payment' }
    : isDone
      ? { title: 'Job completed' }
      : {
          title: 'Generate invoice',
          description: `Complete service for ${booking.seekerId?.name || 'customer'}`,
          footer: (
            <>
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button
                type="submit"
                form="invoice-form"
                loading={isSubmitting}
                disabled={paymentMethod === 'cash' && isCashDisabled}
                iconLeft={<CheckCircle size={18} />}
              >
                {paymentMethod === 'cash' ? 'Confirm cash and deduct fee' : 'Generate invoice for online payment'}
              </Button>
            </>
          ),
        };

  closeRef.current = generatedInvoice ? handleFinalClose : onClose;

  return (
    <Modal open size="lg" onClose={stableClose} {...modalProps}>
      {awaitingPayment && (
        <div className="flex flex-col items-center gap-5 py-2 text-center">
          <span className="grid size-16 place-items-center rounded-full bg-warning-soft text-warning"><Hourglass size={30} aria-hidden="true" /></span>
          <div>
            <p className="tnum font-display text-2xl font-semibold text-ink">{inr(generatedInvoice.grandTotal)}</p>
            <p className="mt-1 text-sm text-ink-2">Invoice <b className="text-ink">{generatedInvoice.invoiceNumber}</b> is waiting for the customer to pay online through Razorpay.</p>
          </div>
          <p className="max-w-sm rounded-card bg-brand-soft px-4 py-2 text-sm text-brand-ink" role="status" aria-live="polite">
            Awaiting seeker payment. This updates automatically when they pay, and you can safely close this window.
          </p>
          <div className="flex w-full flex-col gap-2 sm:flex-row-reverse">
            <Button fullWidth variant="secondary" loading={checking} iconLeft={<RefreshCw size={16} />} onClick={() => refreshInvoice(true)}>Check status</Button>
            <Button fullWidth variant="ghost" onClick={handleFinalClose}>Close</Button>
          </div>
        </div>
      )}

      {isForm && (
        <form id="invoice-form" onSubmit={handleSubmit} className="flex flex-col gap-6">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 flex w-full items-center justify-between text-sm font-semibold text-ink">
              Service items
              <Button type="button" size="sm" variant="soft" iconLeft={<Plus size={15} />} onClick={handleAddItem}>Add item</Button>
            </legend>
            {items.map((item, index) => (
              <div key={index} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_9rem_auto]">
                <Input
                  aria-label={`Item ${index + 1} description`}
                  placeholder="e.g. Pipe repair"
                  value={item.description}
                  onChange={(e) => handleItemChange(index, 'description', e.target.value)}
                  wrapperClassName="col-span-2 sm:col-span-1"
                  required
                />
                <Input
                  aria-label={`Item ${index + 1} amount`}
                  type="number"
                  inputMode="decimal"
                  placeholder="Amount"
                  min="0"
                  value={item.amount}
                  onChange={(e) => handleItemChange(index, 'amount', e.target.value)}
                  iconLeft={<IndianRupee size={14} />}
                  required
                />
                <Button type="button" variant="ghost" aria-label={`Remove item ${index + 1}`} onClick={() => handleRemoveItem(index)} disabled={items.length === 1} className="text-danger">
                  <Trash2 size={18} />
                </Button>
              </div>
            ))}
          </fieldset>

          <dl className="flex flex-col gap-2.5 rounded-card bg-surface-2 p-4 text-sm">
            <div className="flex justify-between"><dt className="text-ink-2">Service subtotal</dt><dd className="tnum font-medium text-ink">{inr(totals.subTotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-2">Visiting charge</dt><dd className="tnum font-medium text-ink">{inr(visitingCharge)}</dd></div>
            <div className="flex items-center justify-between border-t border-line pt-2.5"><dt className="font-semibold text-ink">Grand total</dt><dd className="tnum font-display text-xl font-semibold text-ink">{inr(totals.grandTotal)}</dd></div>
            <div className="flex justify-between text-xs text-ink-3"><dt>Platform fee (2%) deducted from wallet on cash</dt><dd className="tnum">{inr(Math.round(totals.platformFee * 100) / 100)}</dd></div>
          </dl>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-ink">Payment method</legend>
            <div className="grid grid-cols-2 gap-3" role="radiogroup">
              {[
                { id: 'cash', label: 'Cash', icon: Wallet, note: isCashDisabled ? 'Low wallet balance' : 'Collected in person' },
                { id: 'online', label: 'Online', icon: CreditCard, note: 'Customer pays via Razorpay' },
              ].map(({ id, label, icon, note }) => {
                const Icon = icon;
                const active = paymentMethod === id;
                const disabled = id === 'cash' && isCashDisabled;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setPaymentMethod(id)}
                    className={cx(
                      'flex flex-col items-start gap-1 rounded-card border p-3.5 text-left transition-colors',
                      active ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface hover:border-ink-3',
                      disabled && 'opacity-70'
                    )}
                  >
                    <Icon size={20} className={active ? 'text-brand' : 'text-ink-3'} aria-hidden="true" />
                    <span className="text-sm font-semibold text-ink">{label}</span>
                    <span className={cx('text-xs', disabled ? 'text-danger' : 'text-ink-3')}>{note}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        </form>
      )}

      {isDone && generatedInvoice && (
        <div className="flex flex-col items-center gap-5 py-2 text-center">
          <span className="grid size-16 place-items-center rounded-full bg-success-soft text-success"><CheckCircle size={34} aria-hidden="true" /></span>
          <p className="max-w-sm text-ink-2">
            The service is finalised and invoice <b className="text-ink">{generatedInvoice.invoiceNumber}</b> has been generated{generatedInvoice.paymentMethod === 'online' ? ' and paid online' : ''}.
          </p>
          <dl className="flex w-full flex-col gap-2.5 rounded-card bg-surface-2 p-4 text-sm">
            <div className="flex justify-between"><dt className="text-ink-2">Customer</dt><dd className="font-semibold text-ink">{booking.seekerId?.name}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-2">Total</dt><dd className="tnum font-semibold text-ink">{inr(generatedInvoice.grandTotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-2">Payment</dt><dd className="font-semibold capitalize text-ink">{generatedInvoice.paymentMethod}</dd></div>
          </dl>
          <div className="flex w-full flex-col gap-2 sm:flex-row-reverse">
            <Button fullWidth iconLeft={<Download size={18} />} onClick={handleDownload}>Download invoice PDF</Button>
            <Button fullWidth variant="secondary" onClick={handleFinalClose}>Done</Button>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default InvoiceBuilder;
