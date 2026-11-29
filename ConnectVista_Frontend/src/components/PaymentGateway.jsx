import { useState } from 'react';
import { ShieldCheck, CreditCard, Smartphone, Building2, Wallet, AlertCircle } from 'lucide-react';
import { openRazorpayCheckout } from '../services/razorpayService';
import API from '../services/api';
import toast from 'react-hot-toast';
import { Button, Modal } from './ui';

const methods = [
  { icon: CreditCard, label: 'Card' },
  { icon: Smartphone, label: 'UPI' },
  { icon: Building2, label: 'Net Banking' },
  { icon: Wallet, label: 'Wallet' },
];

const PaymentGateway = ({ amount, plan, duration, onSuccess, onClose }) => {
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState(null);

  const handlePay = async () => {
    setPaying(true);
    setPayError(null);
    try {
      // Create Razorpay order for wallet top-up
      const orderRes = await API.post('/wallet/create-topup-order', { amount });

      if (!orderRes.data.success) {
        throw new Error(orderRes.data.message || 'Failed to create payment order');
      }

      const { orderId, amount: orderAmount } = orderRes.data.data;

      // Open Razorpay checkout
      const paymentResult = await openRazorpayCheckout({
        orderId,
        amount: orderAmount,
        name: 'ConnectVista',
        description: plan ? `${plan} — ${duration}` : 'Wallet Top-Up'
      });

      // Verify and credit wallet
      const verifyRes = await API.post('/wallet/topup', {
        razorpayOrderId: paymentResult.razorpay_order_id,
        razorpayPaymentId: paymentResult.razorpay_payment_id,
        razorpaySignature: paymentResult.razorpay_signature,
        amount: orderAmount
      });

      if (verifyRes.data.success) {
        onSuccess({ transactionId: paymentResult.razorpay_payment_id });
      } else {
        throw new Error(verifyRes.data.message || 'Payment verification failed');
      }
    } catch (err) {
      if (err.message === 'Payment cancelled by user') {
        toast.error('Payment cancelled.');
        setPayError('Payment was cancelled. You have not been charged.');
      } else {
        toast.error(err.message || 'Payment failed. Please try again.');
        setPayError(err.message || 'Payment failed. Please try again.');
      }
    } finally {
      setPaying(false);
    }
  };

  const shown = Number(amount).toLocaleString();

  return (
    <Modal open onClose={onClose} dismissible={!paying} size="sm" title="Secure payment" description="Processed by Razorpay in a secure window.">
      <div className="rounded-control bg-surface-2 p-5 text-center">
        <p className="text-sm text-ink-2">Amount to pay</p>
        <p className="tnum mt-1 font-display text-h1 font-bold text-ink">₹{shown}</p>
        {plan && <p className="mt-1 text-sm text-ink-3">{plan} - {duration}</p>}
      </div>

      <p className="mb-2 mt-5 text-sm font-semibold text-ink">Accepted payment methods</p>
      <ul className="grid grid-cols-2 gap-2">
        {methods.map((m) => (
          <li key={m.label} className="flex items-center gap-2 rounded-control border border-line px-3 py-2 text-sm text-ink-2">
            <m.icon size={15} className="shrink-0 text-ink-3" aria-hidden="true" />
            {m.label}
          </li>
        ))}
      </ul>

      <p className="mt-4 text-xs text-ink-3">
        Test mode: card <span className="tnum font-semibold text-ink-2">4111 1111 1111 1111</span>, any future expiry, any CVV, OTP <span className="tnum font-semibold text-ink-2">123456</span>.
      </p>

      <div aria-live="polite">
        {payError && (
          <div role="alert" className="mt-4 flex gap-3 rounded-control bg-danger-soft p-3 text-sm">
            <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
            <p className="min-w-0 break-words text-ink">{payError}</p>
          </div>
        )}
      </div>

      <Button className="mt-5" size="lg" fullWidth onClick={handlePay} loading={paying} iconLeft={<ShieldCheck size={18} aria-hidden="true" />}>
        {paying ? 'Opening Razorpay...' : payError ? <>Try again, pay <span className="tnum">₹{shown}</span></> : <>Pay <span className="tnum">₹{shown}</span></>}
      </Button>
    </Modal>
  );
};

export default PaymentGateway;
