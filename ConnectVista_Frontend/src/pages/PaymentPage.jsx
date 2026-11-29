import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, CreditCard, Smartphone, Building2, Wallet, AlertCircle, Lock } from 'lucide-react';
import { toast } from 'react-hot-toast';
import API from '../services/api';
import { openRazorpayCheckout } from '../services/razorpayService';
import { Button, Card, Badge } from '../components/ui';

const methods = [
  { icon: CreditCard, label: 'Credit / Debit Card' },
  { icon: Smartphone, label: 'UPI' },
  { icon: Building2, label: 'Net Banking' },
  { icon: Wallet, label: 'Wallet' },
];

export default function PaymentPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { amount, plan, duration, isPreSubscription, originalAmount } = location.state || {};
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState(null);

  useEffect(() => {
    if (!amount || !plan || !duration) {
      navigate('/service-provider/subscription');
    }
  }, [amount, plan, duration, navigate]);

  const handlePay = async () => {
    setPaying(true);
    setPayError(null);
    try {
      // Step 1: Create Razorpay order on backend
      const orderRes = await API.post('/subscriptions/create-order', {
        plan,
        duration,
        isPreSubscription
      });

      if (!orderRes.data.success) {
        throw new Error(orderRes.data.message || 'Failed to create payment order');
      }

      const { orderId, amount: orderAmount } = orderRes.data.data;

      // Step 2: Open Razorpay checkout
      const paymentResult = await openRazorpayCheckout({
        orderId,
        amount: orderAmount,
        name: 'ConnectVista',
        description: `${plan} Plan - ${duration === 'yearly' ? 'Yearly' : 'Monthly'}`
      });

      // Step 3: Verify payment and activate subscription
      const verifyRes = await API.post('/subscriptions/subscribe', {
        plan,
        duration,
        isPreSubscription,
        razorpayOrderId: paymentResult.razorpay_order_id,
        razorpayPaymentId: paymentResult.razorpay_payment_id,
        razorpaySignature: paymentResult.razorpay_signature
      });

      if (verifyRes.data.success) {
        toast.success('Subscription activated successfully!');
        navigate('/service-provider/subscription');
      } else {
        throw new Error(verifyRes.data.message || 'Payment verification failed');
      }
    } catch (err) {
      if (err.message === 'Payment cancelled by user') {
        toast.error('Payment cancelled.');
        setPayError('Payment was cancelled. You have not been charged. You can try again when ready.');
      } else {
        toast.error(err.message || 'Payment failed. Please try again.');
        setPayError(err.message || 'Payment failed. Please try again.');
      }
    } finally {
      setPaying(false);
    }
  };

  const cycle = duration === 'yearly' ? 'Yearly' : 'Monthly';
  const total = amount?.toLocaleString();

  return (
    <div className="flex min-h-screen items-start justify-center bg-bg px-4 py-6 text-ink sm:items-center sm:py-10">
      <main id="main" className="rise w-full max-w-md">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/service-provider/subscription')} disabled={paying} iconLeft={<ArrowLeft size={16} aria-hidden="true" />}>
            Back to plans
          </Button>
          <Badge tone="success" icon={<Lock size={12} aria-hidden="true" />}>Secure checkout</Badge>
        </div>

        <Card padding="none" className="overflow-hidden">
          <div className="p-6 sm:p-8">
            <h1 className="font-display text-h2 font-bold text-ink">Complete your payment</h1>
            <dl className="mt-6 divide-y divide-line text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-2">Plan</dt>
                <dd className="font-semibold text-ink">{plan}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-ink-2">Billing</dt>
                <dd className="font-semibold text-ink">{cycle}</dd>
              </div>
              {isPreSubscription && (
                <>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-ink-2">Original price</dt>
                    <dd className="tnum text-ink-3 line-through">₹{originalAmount?.toLocaleString()}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-ink-2">Pre-subscription discount</dt>
                    <dd><Badge tone="success">20% off applied</Badge></dd>
                  </div>
                </>
              )}
              <div className="flex items-baseline justify-between gap-4 pt-4">
                <dt className="font-semibold text-ink">Total due</dt>
                <dd className="tnum font-display text-h1 font-bold text-ink">₹{total}</dd>
              </div>
            </dl>
          </div>

          <div className="border-t border-line bg-surface-2 p-6 sm:px-8">
            <h2 className="text-sm font-semibold text-ink">Pay with</h2>
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {methods.map((m) => (
                <li key={m.label} className="flex items-center gap-2 rounded-control bg-surface px-3 py-2.5 text-sm text-ink-2">
                  <m.icon size={16} className="shrink-0 text-ink-3" aria-hidden="true" />
                  {m.label}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-ink-3">
              Payments are processed by Razorpay in a secure window. Test mode: card <span className="tnum font-semibold text-ink-2">4111 1111 1111 1111</span>, any future expiry, any CVV, OTP <span className="tnum font-semibold text-ink-2">123456</span>.
            </p>
          </div>

          <div className="p-6 sm:px-8">
            <div aria-live="polite">
              {payError && (
                <div role="alert" className="mb-4 flex gap-3 rounded-control bg-danger-soft p-3.5 text-sm">
                  <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                  <p className="min-w-0 break-words text-ink">{payError}</p>
                </div>
              )}
            </div>
            <Button size="lg" fullWidth onClick={handlePay} loading={paying} iconLeft={<ShieldCheck size={18} aria-hidden="true" />}>
              {paying ? 'Opening Razorpay...' : payError ? <>Try again, pay <span className="tnum">₹{total}</span></> : <>Pay <span className="tnum">₹{total}</span> via Razorpay</>}
            </Button>
            <p className="mt-3 text-center text-xs text-ink-3">Your subscription activates as soon as the payment is verified.</p>
          </div>
        </Card>
      </main>
    </div>
  );
}
