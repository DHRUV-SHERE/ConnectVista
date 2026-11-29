import { useState, useEffect, useCallback } from 'react';
import { Check, Tag, AlertTriangle, CalendarClock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import API from '../../services/api';
import { useModal } from '../../contexts/ModalContext';
import { Button, Card, Badge, Tabs, Skeleton, EmptyState, PageHeader } from '../../components/ui';
import { inr, fmtDate } from '../../components/ServiceProvider/providerUtils';

const plans = [
  { name: 'Basic', monthly: 499, yearly: 4999, features: ['10 Bookings/month', 'Basic Support', 'Profile Listing'] },
  { name: 'Professional', monthly: 999, yearly: 9999, features: ['50 Bookings/month', 'Priority Support', 'Featured Listing', 'Analytics'] },
  { name: 'Business', monthly: 1999, yearly: 19999, features: ['Unlimited Bookings', '24/7 Support', 'Top Listing', 'Advanced Analytics', 'Marketing Tools'] },
  { name: 'Enterprise', monthly: 4999, yearly: 49999, features: ['Everything in Business', 'Dedicated Manager', 'Custom Integration', 'API Access'] },
];
const DURATIONS = [
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly (save 17%)' },
];

const Features = ({ items }) => (
  <ul className="flex flex-col gap-2.5">
    {items.map((f) => (
      <li key={f} className="flex items-start gap-2.5 text-sm text-ink-2">
        <Check size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
        {f}
      </li>
    ))}
  </ul>
);

export default function ServiceProviderSubscription() {
  const navigate = useNavigate();
  const { confirm } = useModal();
  const [duration, setDuration] = useState('monthly');
  const [currentSubscription, setCurrentSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [discountEligible, setDiscountEligible] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const fetchSubscription = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const res = await API.get('/subscriptions/my-subscription');
      if (res.data.success) {
        setCurrentSubscription(res.data.data);
        setDiscountEligible(res.data.discountEligible);
        if (res.data.data) setDuration(res.data.data.duration);
      }
    } catch (err) {
      if (err.response?.status !== 401) {
        console.error(err);
        setError(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchSubscription(); }, [fetchSubscription]);

  const handleCancel = async () => {
    const confirmed = await confirm('Cancel Subscription', 'Are you sure you want to cancel your subscription?');
    if (!confirmed) return;
    try {
      setCancelling(true);
      await API.post('/subscriptions/cancel');
      toast.success('Subscription cancelled');
      setCurrentSubscription(null);
      setDiscountEligible(false);
    } catch {
      toast.error('Failed to cancel');
    } finally {
      setCancelling(false);
    }
  };

  const handleSelectPlan = (planName) => {
    const plan = plans.find((p) => p.name === planName);
    let amount = duration === 'yearly' ? plan.yearly : plan.monthly;
    if (discountEligible) amount = Math.round(amount * 0.8);
    navigate('/payment', {
      state: {
        amount,
        plan: planName,
        duration,
        isPreSubscription: discountEligible,
        originalAmount: duration === 'yearly' ? plan.yearly : plan.monthly,
      },
    });
  };

  if (loading) {
    return (
      <div aria-busy="true">
        <PageHeader title="Subscription" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-80 w-full" />)}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <>
        <PageHeader title="Subscription" />
        <EmptyState icon={AlertTriangle} title="Could not load your subscription" description="Check your connection and try again." action={<Button onClick={fetchSubscription}>Retry</Button>} />
      </>
    );
  }

  const showPlans = !currentSubscription;
  const currentPlan = currentSubscription ? plans.find((p) => p.name === currentSubscription.plan) : null;

  const openPlans = () => { setCurrentSubscription(null); setLoading(false); };

  const discountBanner = discountEligible && (
    <Card tone="brand" padding="sm" className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Tag size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
        <div>
          <p className="font-semibold text-ink">20% off when you renew early</p>
          <p className="text-sm text-ink-2">Your subscription is expiring soon. Renew now and get a flat 20% discount on any plan.</p>
        </div>
      </div>
      {!showPlans && <Button onClick={openPlans}>Claim discount</Button>}
    </Card>
  );

  if (!showPlans && currentPlan) {
    const amount = currentSubscription.duration === 'yearly' ? currentPlan.yearly : currentPlan.monthly;
    const start = new Date(currentSubscription.startDate).getTime();
    const end = new Date(currentSubscription.endDate).getTime();
    const pct = Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100));
    const daysLeft = Math.max(0, Math.ceil((end - Date.now()) / 86400000));

    return (
      <div>
        <PageHeader title="Subscription" description="Manage your current plan." />
        {discountBanner}
        <Card padding="lg" className="max-w-3xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <Badge tone="success" dot>Active</Badge>
              <h2 className="mt-3 font-display text-3xl font-semibold text-ink">{currentSubscription.plan} plan</h2>
              <p className="tnum mt-1 text-ink-2"><span className="text-2xl font-semibold text-ink">{inr(amount)}</span> per {currentSubscription.duration === 'yearly' ? 'year' : 'month'}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={openPlans}>Change plan</Button>
              <Button variant="secondary" onClick={handleCancel} loading={cancelling} className="text-danger">Cancel plan</Button>
            </div>
          </div>

          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between text-sm text-ink-2">
              <span className="inline-flex items-center gap-1.5"><CalendarClock size={16} aria-hidden="true" /> {daysLeft} day{daysLeft === 1 ? '' : 's'} left</span>
              <span className="tnum">{fmtDate(currentSubscription.startDate)} to {fmtDate(currentSubscription.endDate)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Subscription period used">
              <div className="h-full rounded-full bg-brand-solid" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="mt-6 border-t border-line pt-6">
            <h3 className="mb-3 font-semibold text-ink">Included</h3>
            <Features items={currentPlan.features} />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Choose your plan"
        description="Pick the plan that fits your business. Change or cancel any time."
        actions={<Tabs variant="pill" tabs={DURATIONS} value={duration} onChange={setDuration} aria-label="Billing period" />}
      />
      {discountBanner}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan, idx) => {
          const base = duration === 'yearly' ? plan.yearly : plan.monthly;
          const price = discountEligible ? Math.round(base * 0.8) : base;
          const popular = idx === 1;
          return (
            <Card key={plan.name} padding="lg" className={`flex flex-col ${popular ? 'border-brand ring-1 ring-brand' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-semibold text-ink">{plan.name}</h2>
                {popular && <Badge tone="brand">Most chosen</Badge>}
              </div>
              <p className="tnum mt-4 font-display text-4xl font-semibold tracking-tight text-ink">{inr(price)}</p>
              <p className="tnum mt-1 text-sm text-ink-3">
                per {duration === 'yearly' ? 'year' : 'month'}
                {discountEligible && <span className="ml-2 line-through">{inr(base)}</span>}
              </p>
              <div className="my-6 flex-1"><Features items={plan.features} /></div>
              <Button variant={popular ? 'primary' : 'secondary'} fullWidth onClick={() => handleSelectPlan(plan.name)}>Get started</Button>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
