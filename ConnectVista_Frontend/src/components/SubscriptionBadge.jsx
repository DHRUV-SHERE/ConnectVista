import { useEffect, useState } from 'react';
import { Crown, Calendar } from 'lucide-react';
import API from '../services/api';

export default function SubscriptionBadge() {
  const [subscription, setSubscription] = useState(null);

  useEffect(() => {
    const fetchSub = async () => {
      try {
        const res = await API.get('/subscriptions/my-subscription');
        if (res.data.success && res.data.data) {
          setSubscription(res.data.data);
        }
      } catch (err) {
        console.error(err);
      }
    };
    fetchSub();
  }, []);

  if (!subscription) return null;

  return (
    <div className="rounded-card border border-success/30 bg-success-soft p-4">
      <div className="mb-2 flex items-center gap-2">
        <Crown size={20} className="text-success" aria-hidden="true" />
        <span className="font-semibold text-ink">{subscription.plan} Plan</span>
      </div>
      <div className="flex items-center gap-2 text-sm text-ink-2">
        <Calendar size={16} aria-hidden="true" />
        <span>Expires: {new Date(subscription.endDate).toLocaleDateString()}</span>
      </div>
    </div>
  );
}
