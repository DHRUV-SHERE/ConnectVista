import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Bell, Flag, Landmark, LifeBuoy, ListPlus, Mail, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { cx } from './ui';
import { io } from 'socket.io-client';
import { getAdminNotifications, getErrorMessage, markAllNotificationsRead, markNotificationRead, TOKEN_KEY } from '../services/api';
import { timeAgo } from '../lib/format';

const POLL_MS = 120_000; // safety net only; live updates arrive over the socket
const API_ORIGIN = (() => {
  try { return new URL(import.meta.env.VITE_API_URL || 'http://localhost:5000/api').origin; } catch { return 'http://localhost:5000'; }
})();

const QUEUES = [
  { key: 'verifications', label: 'Provider verifications', hint: 'awaiting review', icon: ShieldCheck, to: '/admin/verification' },
  { key: 'supportTickets', label: 'Open support requests', hint: 'need a reply', icon: LifeBuoy, to: '/admin/support' },
  { key: 'contacts', label: 'Pending contact messages', hint: 'unanswered', icon: Mail, to: '/admin/contacts' },
  { key: 'reports', label: 'Open reports', hint: 'to review', icon: Flag, to: '/admin/reports' },
  { key: 'payouts', label: 'Payout requests', hint: 'to process', icon: Landmark, to: '/admin/payouts' },
  { key: 'refunds', label: 'Refunds required', hint: 'to issue', icon: AlertTriangle, to: '/admin/payments' },
  { key: 'serviceRequests', label: 'Service requests', hint: 'to review', icon: ListPlus, to: '/admin/service-requests' },
];

/** Header bell: live queue counts + latest admin events (socket-driven, with a 2 minute poll as a safety net). */
export default function NotificationBell() {
  const navigate = useNavigate();
  const [state, setState] = useState({ pending: null, events: [], unread: 0, failed: false });
  const [open, setOpen] = useState(false);
  const root = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await getAdminNotifications({ limit: 8 });
      const b = res.data || {};
      setState({ pending: b.pending || null, events: b.data || [], unread: b.unreadCount || 0, failed: false });
    } catch {
      setState((s) => ({ ...s, failed: true }));
    }
  }, []);

  useEffect(() => {
    let timer = null;
    const start = () => {
      if (timer || document.visibilityState !== 'visible') return;
      load();
      timer = setInterval(load, POLL_MS);
    };
    const stop = () => { clearInterval(timer); timer = null; };
    const onVis = () => (document.visibilityState === 'visible' ? start() : stop());
    start();
    document.addEventListener('visibilitychange', onVis);
    return () => { stop(); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);

  // Live admin events (new verification upload, support ticket, contact message, ...)
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return undefined;
    const socket = io(API_ORIGIN, {
      auth: (cb) => cb({ token: localStorage.getItem(TOKEN_KEY) }),
      transports: ['websocket', 'polling'],
      reconnectionDelayMax: 10000
    });
    let first = true;
    socket.on('connect', () => { if (!first) load(); first = false; }); // resync after a reconnect
    socket.on('notification:new', () => load());
    socket.on('notification:counts', () => load());
    return () => { socket.removeAllListeners(); socket.disconnect(); };
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const total = state.pending?.total ?? 0;
  const badge = total > 0 ? total : state.unread;

  const go = (to) => { setOpen(false); navigate(to); };

  const markAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setState((s) => ({ ...s, unread: 0, events: s.events.map((e) => ({ ...e, isRead: true })) }));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const openEvent = async (n) => {
    if (!n.isRead) {
      setState((s) => ({
        ...s, unread: Math.max(0, s.unread - 1),
        events: s.events.map((e) => (e._id === n._id ? { ...e, isRead: true } : e)),
      }));
      markNotificationRead(n._id).catch(() => load());
    }
    if (n.actionUrl) go(n.actionUrl);
  };

  return (
    <div className="relative" ref={root}>
      <button
        type="button"
        onClick={() => { setOpen((o) => !o); if (!open) load(); }}
        aria-label={badge > 0 ? `Notifications, ${badge} need attention` : 'Notifications'}
        aria-haspopup="true"
        aria-expanded={open}
        className="relative grid size-9 place-items-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink"
      >
        <Bell size={18} aria-hidden="true" />
        {badge > 0 && (
          <span aria-hidden="true" className="tnum absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[0.625rem] font-bold leading-4 text-white">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>

      {open && (
        <div role="region" aria-label="Notifications"
          className="fixed inset-x-3 top-14 z-40 max-h-[75dvh] overflow-y-auto rounded-card border border-line bg-surface shadow-lg animate-pop sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-1 sm:w-96">
          <div className="border-b border-line px-4 py-2.5">
            <h2 className="text-sm font-semibold text-ink">Needs attention</h2>
          </div>
          <ul className="divide-y divide-line">
            {QUEUES.map((q) => {
              const n = state.pending?.[q.key] ?? 0;
              return (
                <li key={q.key}>
                  <button type="button" onClick={() => go(q.to)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-surface-2">
                    <q.icon size={16} aria-hidden="true" className="shrink-0 text-ink-3" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ink">{q.label}</span>
                      <span className="block text-xs text-ink-3">{n} {q.hint}</span>
                    </span>
                    <span className={cx('tnum rounded-full px-2 py-0.5 text-xs font-semibold', n > 0 ? 'bg-warning-soft text-warning' : 'bg-surface-2 text-ink-3')}>{n}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between gap-2 border-y border-line px-4 py-2.5">
            <h2 className="text-sm font-semibold text-ink">Recent events</h2>
            {state.unread > 0 && (
              <button type="button" onClick={markAllRead} className="text-xs font-medium text-brand hover:underline">Mark all read</button>
            )}
          </div>
          {state.failed && !state.events.length ? (
            <p className="px-4 py-6 text-center text-sm text-ink-3">Could not load notifications. Retrying shortly.</p>
          ) : state.events.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-ink-3">No events yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {state.events.map((n) => (
                <li key={n._id}>
                  <button type="button" onClick={() => openEvent(n)} className="flex w-full items-start gap-3 px-4 py-2.5 text-left text-sm hover:bg-surface-2">
                    <span aria-hidden="true" className={cx('mt-1.5 size-2 shrink-0 rounded-full', n.isRead ? 'bg-transparent' : 'bg-brand')} />
                    <span className="min-w-0 flex-1">
                      <span className={cx('block truncate', n.isRead ? 'text-ink-2' : 'font-medium text-ink')}>{n.title}</span>
                      {n.message && <span className="line-clamp-2 text-xs text-ink-3">{n.message}</span>}
                    </span>
                    <time className="shrink-0 text-xs text-ink-3" dateTime={new Date(n.createdAt).toISOString()}>{timeAgo(n.createdAt)}</time>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
