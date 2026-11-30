import SEO from "../../components/SEO";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Bell, BellOff, Calendar, CheckCheck, ChevronLeft, ChevronRight, CircleDollarSign, Megaphone, MessageSquare, ShieldCheck, Star, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { serviceAPI } from "../../services/serviceAPI";
import { useSocket } from "../../contexts/SocketContext";
import { Button, EmptyState, PageHeader, Skeleton, Tabs, cx } from "../../components/ui";

const TABS = [
  { id: "all", label: "All" },
  { id: "booking", label: "Bookings" },
  { id: "payment", label: "Payments" },
  { id: "chat", label: "Messages" },
  { id: "review", label: "Reviews" },
  { id: "system", label: "System" },
];
const ICONS = { booking: Calendar, payment: CircleDollarSign, verification: ShieldCheck, review: Star, promotion: Megaphone, chat: MessageSquare, admin: Bell, system: Bell };

const timeAgo = (d) => {
  const s = Math.floor((Date.now() - new Date(d)) / 1000);
  if (s < 60) return "Just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)} d ago`;
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

const UserNotifications = () => {
  const [filter, setFilter] = useState("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ status: "loading", items: [], pagination: null });
  const { subscribe, unreadCount, setInitialUnreadCount, updateUnreadCount } = useSocket();

  const fetchNotifications = useCallback(async (silent = false) => {
    if (!silent) setState((s) => ({ ...s, status: "loading" }));
    try {
      const res = await serviceAPI.getNotifications({ page, limit: 20, category: filter === "all" ? undefined : filter, isRead: unreadOnly ? false : undefined });
      if (!res.success) throw new Error(res.message);
      setState({ status: "ready", items: res.data.notifications || [], pagination: res.data.pagination });
    } catch (e) {
      console.error("Error fetching notifications:", e);
      setState((s) => (silent ? s : { status: "error", items: [], pagination: null }));
    }
  }, [page, filter, unreadOnly]);

  useEffect(() => { fetchNotifications(); }, [fetchNotifications]);

  useEffect(() => {
    serviceAPI.getUnreadCount().then((r) => r.success && setInitialUnreadCount(r.data.unreadCount)).catch(() => {});
  }, [setInitialUnreadCount]);

  useEffect(() => {
    const refresh = () => {
      fetchNotifications(true);
      serviceAPI.getUnreadCount().then((r) => r.success && updateUnreadCount(r.data.unreadCount)).catch(() => {});
    };
    const off = subscribe("all", refresh);
    const offResync = subscribe("socket:reconnected", refresh);
    return () => { off(); offResync(); };
  }, [subscribe, fetchNotifications, updateUnreadCount]);

  const markRead = async (n) => {
    if (n.isRead) return;
    try {
      const res = await serviceAPI.markNotificationAsRead(n._id);
      if (res.success) {
        setState((s) => ({ ...s, items: s.items.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)) }));
        updateUnreadCount(Math.max(0, unreadCount - 1));
      }
    } catch {
      toast.error("Could not mark as read");
    }
  };

  const markAll = async () => {
    try {
      const res = await serviceAPI.markAllNotificationsAsRead();
      if (res.success) {
        setState((s) => ({ ...s, items: s.items.map((x) => ({ ...x, isRead: true })) }));
        updateUnreadCount(0);
        toast.success("All notifications marked as read");
      }
    } catch {
      toast.error("Could not mark all as read");
    }
  };

  const remove = async (n) => {
    try {
      const res = await serviceAPI.deleteNotification(n._id);
      if (res.success) {
        setState((s) => ({ ...s, items: s.items.filter((x) => x._id !== n._id) }));
        if (!n.isRead) updateUnreadCount(Math.max(0, unreadCount - 1));
      }
    } catch {
      toast.error("Could not delete notification");
    }
  };

  const pag = state.pagination;

  return (
    <div className="container-page max-w-3xl py-6 sm:py-10">
      <SEO title="Notifications" noindex />
      <PageHeader
        title="Notifications"
        description={unreadCount > 0 ? `${unreadCount} unread` : "You are all caught up."}
        actions={unreadCount > 0 && <Button variant="secondary" onClick={markAll} iconLeft={<CheckCheck size={16} aria-hidden="true" />}>Mark all as read</Button>}
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs tabs={TABS} value={filter} onChange={(id) => { setFilter(id); setPage(1); }} aria-label="Notification category" />
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" className="size-4" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} />
          Unread only
        </label>
      </div>

      {state.status === "loading" && <div className="space-y-3" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full !rounded-card" />)}</div>}

      {state.status === "error" && (
        <EmptyState icon={AlertCircle} title="Could not load notifications" description="Check your connection and try again." action={<Button onClick={() => fetchNotifications()}>Retry</Button>} />
      )}

      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState icon={BellOff} title={unreadOnly ? "Nothing unread" : "No notifications"} description="Booking updates, payments and reviews will show up here." />
      )}

      {state.status === "ready" && state.items.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-xs">
          {state.items.map((n) => {
            const Icon = ICONS[n.category] || Bell;
            const internal = n.actionUrl && n.actionUrl.startsWith("/");
            return (
              <li key={n._id} className={cx("flex items-start gap-3 px-4 py-4", !n.isRead && "bg-brand-soft/50")}>
                <span className={cx("mt-0.5 grid size-9 shrink-0 place-items-center rounded-full", n.isRead ? "bg-surface-2 text-ink-3" : "bg-brand-soft text-brand")}>
                  <Icon size={17} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className={cx("text-[0.95rem] text-ink", !n.isRead && "font-semibold")}>{n.title}</p>
                    <time className="shrink-0 text-xs text-ink-3" dateTime={n.createdAt}>{timeAgo(n.createdAt)}</time>
                  </div>
                  <p className="mt-0.5 text-sm text-ink-2">{n.message}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    {n.actionUrl && (internal
                      ? <Link to={n.actionUrl} onClick={() => markRead(n)} className="font-medium text-brand hover:underline">View details</Link>
                      : <a href={n.actionUrl} target="_blank" rel="noopener noreferrer" onClick={() => markRead(n)} className="font-medium text-brand hover:underline">View details</a>)}
                    {!n.isRead && <button type="button" onClick={() => markRead(n)} className="text-ink-3 hover:text-ink hover:underline cursor-pointer">Mark as read</button>}
                    <button type="button" onClick={() => remove(n)} aria-label={`Delete notification: ${n.title}`} className="ml-auto inline-flex items-center gap-1 text-ink-3 hover:text-danger cursor-pointer"><Trash2 size={14} aria-hidden="true" />Delete</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pag && pag.totalPages > 1 && (
        <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-3">
          <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)} iconLeft={<ChevronLeft size={16} aria-hidden="true" />}>Previous</Button>
          <span className="tnum text-sm text-ink-2">Page {page} of {pag.totalPages}</span>
          <Button variant="secondary" size="sm" disabled={page === pag.totalPages} onClick={() => setPage((p) => p + 1)} iconRight={<ChevronRight size={16} aria-hidden="true" />}>Next</Button>
        </nav>
      )}
    </div>
  );
};

export default UserNotifications;
