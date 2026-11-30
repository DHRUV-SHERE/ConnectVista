import { Calendar, Star, MessageSquare, TrendingUp, Bell, Check, X, Settings, DollarSign, AlertCircle, Clock, UserCheck, RefreshCw, Shield } from 'lucide-react';
import { useState, useMemo, useEffect, useCallback, memo } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { notificationAPI } from '../../services/notificationAPI';
import { settingsAPI } from '../../services/settingsAPI';
import { useSocket } from '../../contexts/SocketContext';
import { Button, Badge, Card, Tabs, PageHeader, Skeleton, EmptyState, cx } from '../../components/ui';

const getCategoryIcon = (category, type) => {
  switch (category) {
    case 'booking': return Calendar;
    case 'payment': return DollarSign;
    case 'verification': return Shield;
    case 'review': return Star;
    case 'chat': return MessageSquare;
    case 'promotion': return TrendingUp;
    default:
      if (type === 'success') return UserCheck;
      if (type === 'error') return AlertCircle;
      return Bell;
  }
};

const categoryTone = {
  booking: 'brand',
  review: 'warning',
  payment: 'success',
  verification: 'neutral',
  chat: 'brand',
  system: 'neutral',
};

const formatTimeAgo = (dateString) => {
  const date = new Date(dateString);
  const seconds = Math.floor((new Date() - date) / 1000);
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} days ago`;
  return date.toLocaleDateString();
};

const dayLabel = (dateString) => {
  const d = new Date(dateString);
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
};

const NotificationItem = memo(function NotificationItem({ notification, onRead, onDelete }) {
  const Icon = getCategoryIcon(notification.category, notification.type);
  const unread = !notification.isRead;
  return (
    <li className={cx('flex gap-3 px-4 py-4 sm:gap-4 sm:px-5', unread && 'bg-brand-soft/40')}>
      <span className="relative mt-0.5 grid size-10 shrink-0 place-items-center rounded-control bg-surface-2 text-ink-2">
        <Icon size={20} aria-hidden="true" />
        {unread && (
          <span className="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-surface bg-danger">
            <span className="sr-only">Unread</span>
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="font-semibold text-ink">{notification.title}</p>
          {unread && <Badge tone="brand">New</Badge>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-3">
          <span className="inline-flex items-center gap-1">
            <Clock size={12} aria-hidden="true" />
            {formatTimeAgo(notification.createdAt)}
          </span>
          <Badge tone={categoryTone[notification.category] || 'neutral'} className="capitalize">{notification.category}</Badge>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">{notification.message}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {notification.actionUrl && (
            <Button
              as={Link}
              to={notification.actionUrl}
              size="sm"
              onClick={() => unread && onRead(notification._id)}
            >
              View details
            </Button>
          )}
          {unread && (
            <Button size="sm" variant="secondary" onClick={() => onRead(notification._id)}>Mark as read</Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-danger"
            aria-label={`Delete notification: ${notification.title}`}
            title="Delete notification"
            onClick={() => onDelete(notification._id)}
          >
            <X size={16} />
          </Button>
        </div>
      </div>
    </li>
  );
});

const PREFS = [
  { key: 'booking', icon: Calendar, title: 'Bookings', desc: 'New requests, confirmations, cancellations and reschedules' },
  { key: 'payment', icon: DollarSign, title: 'Payments & payouts', desc: 'Payments received, payout updates and invoices' },
  { key: 'review', icon: Star, title: 'Reviews & ratings', desc: 'When a customer reviews your work' },
  { key: 'promotion', icon: TrendingUp, title: 'Tips & promotions', desc: 'Product news and offers for your business' },
];

const Notifications = () => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const { subscribe, unreadCount, categoryCounts, setInitialCounts, refreshCounts } = useSocket();

  const [prefs, setPrefs] = useState(null);
  const [prefsError, setPrefsError] = useState(false);

  const loadPrefs = useCallback(async () => {
    try {
      setPrefsError(false);
      const res = await settingsAPI.getNotificationPreferences();
      if (res.success) setPrefs(res.data); else setPrefsError(true);
    } catch {
      setPrefsError(true);
    }
  }, []);

  useEffect(() => { loadPrefs(); }, [loadPrefs]);

  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      setError(false);
      const response = await notificationAPI.getNotifications({
        page,
        limit: 20,
        category: activeFilter === 'all' || activeFilter === 'unread' ? undefined : activeFilter,
      });
      if (response.success) {
        let notifs = response.data.notifications || [];
        if (activeFilter === 'unread') notifs = notifs.filter((n) => !n.isRead);
        setNotifications(notifs);
        setPagination(response.data.pagination);
      }
    } catch (err) {
      console.error('Error fetching notifications:', err);
      toast.error('Failed to load notifications');
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [page, activeFilter]);

  useEffect(() => {
    fetchNotifications();
    refreshCounts();
  }, [fetchNotifications, refreshCounts]);

  useEffect(() => {
    // a live notification or a reconnect: refetch the current page (the toast comes from SocketContext)
    const offNew = subscribe('notification:new', () => fetchNotifications());
    const offResync = subscribe('socket:reconnected', () => fetchNotifications());
    return () => {
      offNew();
      offResync();
    };
  }, [subscribe, fetchNotifications]);

  const markAsRead = useCallback(async (id) => {
    try {
      const response = await notificationAPI.markAsRead(id);
      if (response.success) {
        setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true, readAt: new Date() } : n)));
      }
    } catch (err) {
      console.error('Error marking as read:', err);
      toast.error('Failed to mark as read');
    }
  }, []);

  const markAllAsRead = async () => {
    try {
      const response = await notificationAPI.markAllAsRead();
      if (response.success) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, readAt: new Date() })));
        setInitialCounts({ total: 0, booking: 0, review: 0, payment: 0, system: 0, verification: 0, promotion: 0 });
        toast.success(`${response.data.modifiedCount} notifications marked as read`);
      }
    } catch (err) {
      console.error('Error marking all as read:', err);
      toast.error('Failed to mark all as read');
    }
  };

  const deleteNotification = useCallback(async (id) => {
    try {
      const response = await notificationAPI.deleteNotification(id);
      if (response.success) setNotifications((prev) => prev.filter((n) => n._id !== id));
    } catch (err) {
      console.error('Error deleting notification:', err);
      toast.error('Failed to delete notification');
    }
  }, []);

  // optimistic toggle, rolled back if the save fails
  const toggleSetting = async (key) => {
    if (!prefs) return;
    const previous = prefs;
    const value = !prefs.categories?.[key];
    setPrefs({ ...prefs, categories: { ...prefs.categories, [key]: value } });
    try {
      const res = await settingsAPI.updateNotificationPreferences({ categories: { [key]: value } });
      if (res.success) setPrefs(res.data);
      toast.success('Notification preferences saved');
    } catch (err) {
      setPrefs(previous);
      toast.error(err.response?.data?.message || 'Could not save preferences');
    }
  };

  // counts are unread totals from the server, so they stay correct across pages
  const tabs = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread', count: unreadCount },
    { id: 'booking', label: 'Bookings', count: categoryCounts?.booking },
    { id: 'payment', label: 'Payments', count: categoryCounts?.payment },
    { id: 'review', label: 'Reviews', count: categoryCounts?.review },
    { id: 'chat', label: 'Messages' },
  ];

  const groups = useMemo(() => {
    const map = new Map();
    notifications.forEach((n) => {
      const label = dayLabel(n.createdAt);
      if (!map.has(label)) map.set(label, []);
      map.get(label).push(n);
    });
    return [...map.entries()];
  }, [notifications]);

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Bookings, payments, reviews and updates about your business."
        actions={
          <>
            <Button variant="secondary" onClick={fetchNotifications} disabled={loading} iconLeft={<RefreshCw size={16} className={loading ? 'animate-spin' : ''} />}>
              Refresh
            </Button>
            {unreadCount > 0 && (
              <Button onClick={markAllAsRead} iconLeft={<Check size={16} />}>Mark all as read</Button>
            )}
          </>
        }
      />

      <Tabs
        aria-label="Notification categories"
        tabs={tabs}
        value={activeFilter}
        onChange={(id) => { setActiveFilter(id); setPage(1); }}
        className="mb-5"
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="Recent activity" aria-busy={loading}>
          {loading ? (
            <Card padding="none">
              <ul className="divide-y divide-line">
                {Array.from({ length: 5 }).map((_, i) => (
                  <li key={i} className="flex gap-4 px-5 py-4">
                    <Skeleton className="size-10 shrink-0 rounded-control!" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-1/3" />
                      <Skeleton lines={2} />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : error ? (
            <EmptyState
              icon={AlertCircle}
              title="Could not load notifications"
              description="Something went wrong while fetching your notifications."
              action={<Button variant="secondary" iconLeft={<RefreshCw size={16} />} onClick={fetchNotifications}>Retry</Button>}
            />
          ) : notifications.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No notifications"
              description={activeFilter === 'unread' ? 'All notifications are read' : `No ${activeFilter === 'all' ? '' : `${activeFilter} `}notifications found`}
            />
          ) : (
            <div className="space-y-5">
              {groups.map(([label, items]) => (
                <div key={label}>
                  <h2 className="mb-2 text-sm font-semibold text-ink-2">{label}</h2>
                  <Card padding="none" className="overflow-hidden">
                    <ul className="divide-y divide-line">
                      {items.map((n) => (
                        <NotificationItem key={n._id} notification={n} onRead={markAsRead} onDelete={deleteNotification} />
                      ))}
                    </ul>
                  </Card>
                </div>
              ))}

              {pagination && pagination.totalPages > 1 && (
                <nav aria-label="Pagination" className="flex items-center justify-center gap-2">
                  <Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
                  <span className="tnum px-2 text-sm text-ink-2">{page} / {pagination.totalPages}</span>
                  <Button size="sm" variant="secondary" disabled={page === pagination.totalPages} onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}>Next</Button>
                </nav>
              )}
            </div>
          )}
        </section>

        <aside aria-labelledby="notif-prefs">
          <Card padding="none" className="h-fit">
            <div className="flex items-center gap-2 border-b border-line px-5 py-4">
              <Settings size={18} className="text-ink-3" aria-hidden="true" />
              <h2 id="notif-prefs" className="text-h3 font-semibold text-ink">Notification preferences</h2>
            </div>
            {prefsError ? (
              <div className="p-5 text-sm text-ink-2">
                <p>Could not load your preferences.</p>
                <Button size="sm" variant="secondary" className="mt-3" iconLeft={<RefreshCw size={14} />} onClick={loadPrefs}>Retry</Button>
              </div>
            ) : !prefs ? (
              <div className="space-y-4 p-5" aria-busy="true">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {PREFS.map(({ key, icon, title, desc }) => {
                    const Icon = icon;
                    const on = !!prefs.categories?.[key];
                    return (
                      <li key={key} className="flex items-center gap-3 px-5 py-4">
                        <Icon size={18} className="shrink-0 text-ink-3" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-ink">{title}</p>
                          <p className="text-xs text-ink-3">{desc}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          aria-label={title}
                          onClick={() => toggleSetting(key)}
                          className={cx(
                            'relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                            on ? 'bg-brand-solid' : 'bg-line-strong'
                          )}
                        >
                          <span className={cx('absolute top-0.5 left-0.5 size-5 rounded-full bg-surface shadow-sm transition-transform', on && 'translate-x-5')} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className="border-t border-line px-5 py-3 text-xs text-ink-3">
                  System and verification updates are always delivered. Manage email and push channels in{' '}
                  <Link to="/service-provider/settings" className="font-medium text-brand underline-offset-2 hover:underline">Settings</Link>.
                </p>
              </>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
};

export default Notifications;
