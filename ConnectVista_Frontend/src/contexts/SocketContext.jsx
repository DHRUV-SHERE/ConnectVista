import { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import { useAuth } from './AuthContext';
import { notificationAPI } from '../services/notificationAPI';
import { API_ORIGIN, getToken } from '../services/api';

const SocketContext = createContext(null);

// socket.io must connect to the server ORIGIN; VITE_API_URL ends in /api and would be read as a namespace.
const SOCKET_URL = API_ORIGIN;

const EMPTY_COUNTS = { booking: 0, payment: 0, verification: 0, system: 0, promotion: 0, review: 0, admin: 0, chat: 0 };

// Server events forwarded as-is to subscribe() listeners (pages refresh their data on these).
const FORWARDED_EVENTS = [
  'booking:new',
  'booking:accepted',
  'booking:rejected',
  'booking:cancelled',
  'booking:completed',
  'booking:rescheduled',
  'booking:reschedule-accepted',
  'booking:reschedule-rejected',
  'booking:started',
  'review:new',
  'chat:message',
  'messages_delivered',
  'messages_read'
];

const SEEN_LIMIT = 300;

/** In-app navigation from outside the router tree (SocketProvider wraps the Router). */
const navigateInApp = (url) => {
  if (!url || typeof url !== 'string' || !url.startsWith('/')) return;
  window.history.pushState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

const onChatPathFor = (bookingId) => {
  try {
    return bookingId && window.location.pathname.endsWith(`/chat/${bookingId}`);
  } catch {
    return false;
  }
};

const showToast = (n) => {
  const type = n.type === 'error' ? 'error' : n.type === 'success' ? 'success' : null;
  const body = (
    <button
      type="button"
      onClick={() => {
        toast.dismiss(String(n._id));
        navigateInApp(n.actionUrl);
      }}
      style={{ all: 'unset', cursor: n.actionUrl ? 'pointer' : 'default', display: 'block', textAlign: 'left' }}
    >
      <strong style={{ display: 'block' }}>{n.title}</strong>
      {n.message && <span style={{ display: 'block', fontSize: '0.875em', opacity: 0.85 }}>{n.message}</span>}
    </button>
  );
  const opts = { id: String(n._id), duration: 6000 };
  if (type) toast[type](body, opts);
  else toast(body, opts);
};

export const SocketProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const userId = user?.id || user?._id || null;
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState(EMPTY_COUNTS);
  const listenersRef = useRef(new Map());
  const seenRef = useRef(new Set());

  const dispatch = useCallback((eventType, payload) => {
    listenersRef.current.get(eventType)?.forEach((cb) => {
      try { cb(payload); } catch (e) { console.error('Socket listener failed:', e); }
    });
  }, []);

  const applyCounts = useCallback((counts) => {
    if (!counts) return;
    const { total, ...rest } = counts;
    setCategoryCounts({ ...EMPTY_COUNTS, ...rest });
    if (total !== undefined) setUnreadCount(total);
  }, []);

  // Source of truth is the server: refetch on login, on every (re)connect and when the tab regains focus.
  const refreshCounts = useCallback(async () => {
    try {
      const res = await notificationAPI.getCategoryCounts();
      if (res?.success) applyCounts(res.data);
    } catch (error) {
      console.error('Failed to fetch unread counts:', error);
    }
  }, [applyCounts]);

  const handleNewNotification = useCallback((n) => {
    if (!n || !n._id) return;
    const id = String(n._id);
    if (seenRef.current.has(id)) return; // duplicate delivery (reconnect, multiple emit paths)
    seenRef.current.add(id);
    if (seenRef.current.size > SEEN_LIMIT) seenRef.current.delete(seenRef.current.values().next().value);

    setNotifications((prev) => [n, ...prev].slice(0, 50));
    if (n.isRead !== true) {
      setUnreadCount((c) => c + 1);
      if (n.category) setCategoryCounts((prev) => ({ ...prev, [n.category]: (prev[n.category] || 0) + 1 }));
    }

    // chat messages already raise their own toast (and are silent while that chat is open)
    if (n.category !== 'chat') showToast(n);

    dispatch('notification:new', n);
    dispatch('all', { type: 'notification:new', data: n });
  }, [dispatch]);

  // Connect while authenticated; one socket per login (keyed by user id, not the user object identity).
  useEffect(() => {
    if (!isAuthenticated || !userId || !getToken()) return undefined;

    const s = io(SOCKET_URL, {
      // function form: a fresh token is read on every (re)connect attempt
      auth: (cb) => cb({ token: getToken() }),
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000
    });
    let connectedBefore = false;

    s.on('connect', () => {
      setIsConnected(true);
      refreshCounts();
      if (connectedBefore) dispatch('socket:reconnected', { id: s.id }); // pages resync what they missed
      connectedBefore = true;
    });
    s.on('disconnect', () => setIsConnected(false));
    let authRetries = 0;
    s.on('connect_error', (error) => {
      if (import.meta.env.DEV) console.warn('Socket connection error:', error.message);
      setIsConnected(false);
      // Handshake rejected by the auth middleware (expired access token): socket.io does NOT auto-retry these.
      // A REST call runs the axios refresh-token interceptor; then reconnect with the fresh token.
      if (/token|expired|not found/i.test(error.message) && authRetries < 5) {
        authRetries += 1;
        refreshCounts().finally(() => setTimeout(() => { if (!s.connected && getToken()) s.connect(); }, 1000 * authRetries));
      }
    });

    s.on('notification:new', handleNewNotification);
    s.on('notification:counts', applyCounts);
    s.on('notification:count', (d) => setUnreadCount(d?.count || 0)); // legacy event

    FORWARDED_EVENTS.forEach((evt) => {
      s.on(evt, (data) => {
        if (evt === 'chat:message' && !data?.mine && !onChatPathFor(data?.bookingId)) {
          toast(`New message from ${data?.senderName || 'your booking contact'}`, { id: `chat-${data?.bookingId}` });
        }
        dispatch(evt, data);
      });
    });

    setSocket(s);
    return () => {
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
      setIsConnected(false);
    };
  }, [isAuthenticated, userId, handleNewNotification, applyCounts, refreshCounts, dispatch]);

  // Reset when logged out so the next account never sees stale data.
  useEffect(() => {
    if (isAuthenticated) return;
    seenRef.current.clear();
    setNotifications([]);
    setUnreadCount(0);
    setCategoryCounts(EMPTY_COUNTS);
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) refreshCounts();
  }, [isAuthenticated, refreshCounts]);

  // Browsers throttle background timers/sockets: resync when the tab becomes visible or the network returns.
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshCounts();
        dispatch('socket:reconnected', { reason: 'visible' });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [isAuthenticated, refreshCounts, dispatch]);

  // Unread badge in the browser tab title: "(3) ConnectVista"
  useEffect(() => {
    const strip = (t) => t.replace(/^\(\d+\+?\)\s*/, '');
    const apply = () => {
      const base = strip(document.title);
      document.title = unreadCount > 0 ? `(${unreadCount > 99 ? '99+' : unreadCount}) ${base}` : base;
    };
    apply();
    const mo = new MutationObserver(() => {
      const want = unreadCount > 0 ? `(${unreadCount > 99 ? '99+' : unreadCount}) ${strip(document.title)}` : strip(document.title);
      if (document.title !== want) document.title = want;
    });
    const titleEl = document.querySelector('title');
    if (titleEl) mo.observe(titleEl, { childList: true, characterData: true, subtree: true });
    return () => mo.disconnect();
  }, [unreadCount]);

  const subscribe = useCallback((eventType, callback) => {
    if (!listenersRef.current.has(eventType)) listenersRef.current.set(eventType, new Set());
    listenersRef.current.get(eventType).add(callback);
    return () => listenersRef.current.get(eventType)?.delete(callback);
  }, []);

  const resetUnreadCount = useCallback(() => {
    setUnreadCount(0);
    setCategoryCounts(EMPTY_COUNTS);
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
    resetUnreadCount();
  }, [resetUnreadCount]);

  const setInitialUnreadCount = useCallback((count) => setUnreadCount(count), []);
  const setInitialCounts = useCallback((counts) => applyCounts(counts), [applyCounts]);
  const updateUnreadCount = useCallback((count) => setUnreadCount(count), []);

  const markCategoryAsRead = useCallback(async (category) => {
    try {
      const response = await notificationAPI.markByCategoryAsRead(category);
      if (response.success) applyCounts(response.data);
    } catch (error) {
      console.error('Failed to mark category as read:', error);
    }
  }, [applyCounts]);

  const emit = useCallback((event, data) => {
    if (socket && socket.connected) socket.emit(event, data);
  }, [socket]);

  const value = useMemo(() => ({
    socket,
    isConnected,
    notifications,
    unreadCount,
    categoryCounts,
    subscribe,
    emit,
    refreshCounts,
    resetUnreadCount,
    clearNotifications,
    setInitialUnreadCount,
    setInitialCounts,
    updateUnreadCount,
    markCategoryAsRead
  }), [socket, isConnected, notifications, unreadCount, categoryCounts, subscribe, emit, refreshCounts,
    resetUnreadCount, clearNotifications, setInitialUnreadCount, setInitialCounts, updateUnreadCount, markCategoryAsRead]);

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};

export default SocketContext;
