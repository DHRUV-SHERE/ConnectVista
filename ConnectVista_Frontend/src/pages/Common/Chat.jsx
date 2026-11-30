import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Send, Search, ArrowLeft, MessageSquare, AlertCircle, RotateCw, X, WifiOff, Paperclip, FileText } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSocket } from '../../contexts/SocketContext';
import chatAPI from '../../services/chatService';
import toast from 'react-hot-toast';
import { Button, EmptyState, Modal, Skeleton, cx } from '../../components/ui';
import ChatQuickReplies from '../../components/ServiceProvider/ChatQuickReplies';

const formatTime = (dateString) => {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const dayKey = (dateString) => {
  const d = new Date(dateString);
  return Number.isNaN(d.getTime()) ? 'unknown' : d.toDateString();
};

const dayLabel = (dateString) => {
  const d = new Date(dateString);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};

// Get initials from name (e.g., "Dhruv Prashant Shere" -> "DPS")
const getInitials = (name) => {
  if (!name) return '?';
  return name
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase())
    .join('')
    .substring(0, 3);
};

const Avatar = ({ name, size = 'md' }) => (
  <span
    aria-hidden="true"
    className={cx(
      'grid shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand-ink',
      size === 'md' ? 'size-11 text-sm' : 'size-10 text-sm'
    )}
  >
    {getInitials(name)}
  </span>
);

const ConversationItem = memo(function ConversationItem({ chat, active, onSelect }) {
  const unread = chat.unreadCount > 0 && !active;
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(chat)}
        aria-current={active ? 'true' : undefined}
        className={cx(
          'flex w-full cursor-pointer items-center gap-3 border-b border-line px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
          active ? 'bg-brand-soft' : 'hover:bg-surface-2'
        )}
      >
        <Avatar name={chat.otherUser?.name} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cx('truncate text-ink', unread ? 'font-bold' : 'font-semibold')}>{chat.otherUser?.name}</span>
            <span className="tnum shrink-0 text-xs text-ink-3">{formatTime(chat.lastMessageTime)}</span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className={cx('truncate text-sm', unread ? 'font-medium text-ink' : 'text-ink-3')}>{chat.lastMessage}</span>
            {unread && (
              <span className="tnum grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-brand-solid px-1.5 text-xs font-semibold text-on-brand">
                <span className="sr-only">Unread messages: </span>
                {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
});

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;
const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';
const ALLOWED_TYPES = ACCEPT.split(',');
const isImage = (a) => /^image\//.test(a?.fileType || '');

const formatSize = (bytes) => {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const lastMessageText = (m) => m?.message || (m?.attachments?.length ? 'Sent an attachment' : '');

const receipt = (msg) => {
  if (msg.status === 'sending') return 'Sending...';
  if (msg.isRead) return 'Seen';
  if (msg.deliveredAt) return 'Delivered';
  return 'Sent';
};

const AttachmentList = ({ attachments, isMine, onOpenImage, onMediaLoad }) => (
  <div className="mb-1.5 flex flex-col gap-1.5">
    {attachments.map((a, i) =>
      isImage(a) ? (
        <button
          key={`${a.fileUrl}-${i}`}
          type="button"
          onClick={() => onOpenImage(a)}
          aria-label={`View image ${a.fileName || ''}`.trim()}
          className="block cursor-zoom-in overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <img
            src={a.fileUrl}
            alt={a.fileName || 'Image attachment'}
            width="224"
            height="176"
            loading="lazy"
            onLoad={onMediaLoad}
            className="h-44 w-56 max-w-full bg-surface-2 object-cover"
          />
        </button>
      ) : (
        <a
          key={`${a.fileUrl}-${i}`}
          href={a.fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cx(
            'flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
            isMine ? 'border-on-brand/30 bg-on-brand/10 text-on-brand' : 'border-line bg-surface-2 text-ink'
          )}
        >
          <FileText size={20} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0">
            <span className="block max-w-[14rem] truncate font-medium">{a.fileName || 'Document.pdf'}</span>
            <span className="block text-xs opacity-75">PDF{a.size ? ` · ${formatSize(a.size)}` : ''} · Opens in a new tab</span>
          </span>
        </a>
      )
    )}
  </div>
);

const MessageBubble = memo(function MessageBubble({ msg, isMine, showReceipt, onRetry, onDiscard, onOpenImage, onMediaLoad }) {
  const failed = msg.status === 'failed';
  const attachments = msg.attachments || [];
  return (
    <div className={cx('flex flex-col', isMine ? 'items-end' : 'items-start')}>
      <div
        className={cx(
          'max-w-[85%] rounded-2xl px-3.5 py-2 sm:max-w-[75%]',
          isMine ? 'rounded-br-md bg-brand-solid text-on-brand' : 'rounded-bl-md border border-line bg-surface text-ink',
          msg.status === 'sending' && 'opacity-70',
          failed && 'ring-2 ring-danger'
        )}
      >
        {attachments.length > 0 && <AttachmentList attachments={attachments} isMine={isMine} onOpenImage={onOpenImage} onMediaLoad={onMediaLoad} />}
        {msg.message && <p className="whitespace-pre-wrap break-words text-[0.95rem] leading-snug">{msg.message}</p>}
        <span className={cx('tnum mt-1 block text-right text-[0.6875rem]', isMine ? 'text-on-brand/75' : 'text-ink-3')}>
          {formatTime(msg.createdAt)}{isMine && !failed && (showReceipt || msg.status) ? ` · ${receipt(msg)}` : ''}
        </span>
      </div>
      {failed && (
        <div className="mt-1 flex items-center gap-3 text-xs text-danger" role="alert">
          <span>Not sent.</span>
          <button type="button" onClick={() => onRetry(msg)} className="inline-flex cursor-pointer items-center gap-1 font-semibold underline">
            <RotateCw size={12} aria-hidden="true" />Retry
          </button>
          <button type="button" onClick={() => onDiscard(msg)} className="inline-flex cursor-pointer items-center gap-1 text-ink-3 hover:text-ink">
            <X size={12} aria-hidden="true" />Discard
          </button>
        </div>
      )}
    </div>
  );
});

const newClientId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
const CLOSED = ['cancelled', 'rejected'];
const PAGE_SIZE = 50;

// Merge server messages into the list: replace optimistic copies (same clientId), skip duplicates, keep order.
const mergeIncoming = (prev, incoming) => {
  let next = prev;
  incoming.forEach((m) => {
    if (!m?._id) return;
    const idx = next.findIndex((x) => x._id === m._id || (m.clientId && x.clientId === m.clientId));
    if (idx >= 0) {
      if (next === prev) next = [...prev];
      next[idx] = { ...next[idx], ...m, status: undefined };
    } else {
      next = [...next, m];
    }
  });
  return next;
};

const Chat = () => {
  const { bookingId: paramBookingId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { subscribe, socket, isConnected } = useSocket();
  const myId = user?.id;
  const rolePrefix = user?.role === 'provider' ? 'service-provider' : user?.role === 'admin' ? 'admin' : 'user';

  const [conversations, setConversations] = useState([]);
  const [activeBookingId, setActiveBookingId] = useState(paramBookingId || null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [listError, setListError] = useState(false);
  const [messagesError, setMessagesError] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const [pending, setPending] = useState([]); // composer attachments: { id, file, previewUrl, status, progress, data }
  const [lightbox, setLightbox] = useState(null);

  const typingClearRef = useRef(null); // auto-clears the remote typing indicator
  const typingEmitRef = useRef({ active: false, timer: null }); // local debounce for stop_typing
  const activeIdRef = useRef(activeBookingId);
  const messagesRef = useRef(messages);
  const stickRef = useRef(true); // keep scrolled to bottom unless the user scrolled up / loaded history
  const scrollerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const uploadsRef = useRef(new Map()); // attachment id -> AbortController
  useEffect(() => { activeIdRef.current = activeBookingId; }, [activeBookingId]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  // URL is the source of truth for the open conversation (back/forward, notification and booking-card links)
  useEffect(() => { setActiveBookingId(paramBookingId || null); }, [paramBookingId]);

  const activeChat = useMemo(() => {
    if (!activeBookingId) return null;
    const found = conversations.find((c) => c.bookingId === activeBookingId);
    if (found) return found;
    return loading ? null : { bookingId: activeBookingId, otherUser: { name: 'Conversation' }, status: undefined };
  }, [conversations, activeBookingId, loading]);

  useEffect(() => {
    if (stickRef.current) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, otherTyping]);

  const fetchConversations = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      setListError(false);
      const response = await chatAPI.getConversations();
      if (response.success) setConversations(response.data);
    } catch (error) {
      console.error('Error fetching conversations:', error);
      if (!silent) { setListError(true); toast.error('Failed to load chats'); }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { fetchConversations(); }, [fetchConversations]);

  const fetchMessages = useCallback(async (bookingId) => {
    try {
      setMessagesLoading(true);
      setMessagesError(false);
      const response = await chatAPI.getMessages(bookingId, { limit: PAGE_SIZE });
      if (response.success && activeIdRef.current === bookingId) {
        stickRef.current = true;
        setMessages(response.data);
        setHasMore(Boolean(response.pagination?.hasMore));
      }
    } catch (error) {
      console.error('Error fetching messages:', error);
      setMessagesError(true);
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  useEffect(() => {
    setMessages([]);
    setHasMore(false);
    if (activeBookingId) fetchMessages(activeBookingId);
  }, [activeBookingId, fetchMessages]);

  // Older history (cursor = oldest loaded server message)
  const loadOlder = async () => {
    const oldest = messages.find((m) => !m.status);
    if (!oldest || loadingOlder) return;
    setLoadingOlder(true);
    const el = scrollerRef.current;
    const prevHeight = el ? el.scrollHeight : 0;
    try {
      const res = await chatAPI.getMessages(activeBookingId, { limit: PAGE_SIZE, before: oldest._id });
      if (res.success) {
        stickRef.current = false;
        setMessages((prev) => [...res.data, ...prev]);
        setHasMore(Boolean(res.pagination?.hasMore));
        requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - prevHeight; });
      }
    } catch {
      toast.error('Could not load earlier messages');
    } finally {
      setLoadingOlder(false);
    }
  };

  // Reconnect / tab-visible resync: fetch whatever arrived while we were away, and refresh the list.
  useEffect(() => subscribe('socket:reconnected', async () => {
    fetchConversations({ silent: true });
    const bookingId = activeIdRef.current;
    if (!bookingId) return;
    const lastServer = [...messagesRef.current].reverse().find((m) => !m.status);
    try {
      const res = lastServer
        ? await chatAPI.getMessages(bookingId, { after: lastServer._id, limit: 200 })
        : await chatAPI.getMessages(bookingId, { limit: PAGE_SIZE });
      if (res.success && activeIdRef.current === bookingId) {
        setMessages((prev) => mergeIncoming(prev, res.data));
      }
    } catch { /* next event or manual retry will resync */ }
  }), [subscribe, fetchConversations]);

  // Tell the server (and the other participant) that this chat has been read.
  const markRead = useCallback((bookingId) => {
    if (!bookingId) return;
    if (socket?.connected) socket.emit('mark_read', { bookingId });
    else chatAPI.markRead(bookingId).catch(() => { /* non-critical */ });
  }, [socket]);

  // Opening a chat (or the socket coming up) marks it read.
  useEffect(() => {
    if (!activeBookingId || messagesLoading || messagesError) return;
    markRead(activeBookingId);
    setConversations((prev) => prev.map((c) => (c.bookingId === activeBookingId && c.unreadCount ? { ...c, unreadCount: 0 } : c)));
  }, [activeBookingId, messagesLoading, messagesError, markRead]);

  // Typing indicator + receipts from the other participant.
  useEffect(() => {
    if (!socket) return undefined;
    const onTyping = (d) => {
      if (d?.bookingId !== activeIdRef.current || d?.userId === myId) return;
      setOtherTyping(true);
      clearTimeout(typingClearRef.current);
      typingClearRef.current = setTimeout(() => setOtherTyping(false), 5000);
    };
    const onStop = (d) => {
      if (d?.bookingId !== activeIdRef.current) return;
      clearTimeout(typingClearRef.current);
      setOtherTyping(false);
    };
    const onRead = (d) => {
      if (d?.bookingId !== activeIdRef.current || d?.readerId === myId) return;
      setMessages((prev) => prev.map((m) => (m.isRead ? m : { ...m, isRead: true, deliveredAt: m.deliveredAt || d.readAt, readAt: d.readAt })));
    };
    socket.on('typing', onTyping);
    socket.on('stop_typing', onStop);
    socket.on('messages_read', onRead);
    return () => {
      socket.off('typing', onTyping);
      socket.off('stop_typing', onStop);
      socket.off('messages_read', onRead);
      clearTimeout(typingClearRef.current);
    };
  }, [socket, myId]);

  useEffect(() => { setOtherTyping(false); }, [activeBookingId]);

  // Debounced local typing: emit once when typing starts, stop_typing after 2s of silence.
  const stopTyping = useCallback(() => {
    const t = typingEmitRef.current;
    clearTimeout(t.timer);
    if (t.active && socket?.connected && activeIdRef.current) socket.emit('stop_typing', { bookingId: activeIdRef.current });
    t.active = false;
  }, [socket]);

  const notifyTyping = useCallback(() => {
    const t = typingEmitRef.current;
    if (!socket?.connected || !activeIdRef.current) return;
    if (!t.active) {
      socket.emit('typing', { bookingId: activeIdRef.current });
      t.active = true;
    }
    clearTimeout(t.timer);
    t.timer = setTimeout(stopTyping, 2000);
  }, [socket, stopTyping]);

  useEffect(() => () => stopTyping(), [activeBookingId, stopTyping]);

  // Live incoming messages and delivery receipts
  useEffect(() => {
    const offMsg = subscribe('chat:message', (data) => {
      const { bookingId, message, mine } = data || {};
      if (!bookingId || !message) return;
      if (bookingId === activeIdRef.current) {
        setMessages((prev) => mergeIncoming(prev, [message]));
        if (!mine) { setOtherTyping(false); markRead(bookingId); }
      }
      setConversations((prev) => {
        if (!prev.some((c) => c.bookingId === bookingId)) { fetchConversations({ silent: true }); return prev; }
        return prev
          .map((c) => (c.bookingId === bookingId
            ? { ...c, lastMessage: lastMessageText(message), lastMessageTime: message.createdAt, unreadCount: mine || bookingId === activeIdRef.current ? c.unreadCount : (c.unreadCount || 0) + 1 }
            : c))
          .sort((a, b) => new Date(b.lastMessageTime) - new Date(a.lastMessageTime));
      });
    });
    const offDelivered = subscribe('messages_delivered', (d) => {
      if (d?.bookingId !== activeIdRef.current) return;
      const ids = new Set(d.messageIds || []);
      setMessages((prev) => prev.map((m) => (ids.has(m._id) ? { ...m, deliveredAt: d.deliveredAt } : m)));
    });
    return () => { offMsg(); offDelivered(); };
  }, [subscribe, markRead, fetchConversations]);

  // Grow the composer with its content
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [newMessage, activeBookingId]);

  // Optimistic send: show immediately, reconcile with the server copy (same clientId), allow retry on failure.
  const deliver = useCallback(async (bookingId, text, clientId, attachments) => {
    try {
      const response = await chatAPI.sendMessage({ bookingId, message: text, clientId, ...(attachments?.length ? { attachments } : {}) });
      if (response.success) {
        if (activeIdRef.current === bookingId) setMessages((prev) => mergeIncoming(prev, [response.data]));
        setConversations((prev) => prev.map((c) => (c.bookingId === bookingId ? { ...c, lastMessage: lastMessageText(response.data), lastMessageTime: response.data.createdAt } : c)));
      }
    } catch (error) {
      if (activeIdRef.current === bookingId) {
        setMessages((prev) => prev.map((m) => (m.clientId === clientId && m.status ? { ...m, status: 'failed' } : m)));
      }
      toast.error(error?.response?.data?.message || 'Message not sent. Tap retry.');
    }
  }, []);

  const uploading = pending.some((p) => p.status === 'uploading');
  const readyAttachments = pending.filter((p) => p.status === 'done');
  const hasUploadError = pending.some((p) => p.status === 'error');
  const canSend = (newMessage.trim().length > 0 || readyAttachments.length > 0) && !uploading && !hasUploadError;

  const clearPending = useCallback(() => {
    uploadsRef.current.forEach((ctrl) => ctrl.abort());
    uploadsRef.current.clear();
    setPending((prev) => { prev.forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl)); return []; });
  }, []);

  // Drafts do not carry over between conversations
  useEffect(() => { clearPending(); }, [activeBookingId, clearPending]);
  useEffect(() => clearPending, [clearPending]);

  const startUpload = useCallback(async (item, bookingId) => {
    const ctrl = new AbortController();
    uploadsRef.current.set(item.id, ctrl);
    const patch = (fields) => setPending((prev) => prev.map((p) => (p.id === item.id ? { ...p, ...fields } : p)));
    patch({ status: 'uploading', progress: 0, error: '' });
    try {
      const res = await chatAPI.uploadAttachment(bookingId, item.file, { signal: ctrl.signal, onProgress: (progress) => patch({ progress }) });
      patch({ status: 'done', progress: 100, data: res.data });
    } catch (error) {
      if (error?.code === 'ERR_CANCELED') return;
      patch({ status: 'error', error: error?.userMessage || error?.response?.data?.message || 'Upload failed' });
    } finally {
      uploadsRef.current.delete(item.id);
    }
  }, []);

  const handleFiles = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !activeBookingId) return;
    const room = MAX_ATTACHMENTS - pending.length;
    if (room <= 0) { toast.error(`You can attach up to ${MAX_ATTACHMENTS} files per message.`); return; }
    const accepted = [];
    files.forEach((file) => {
      if (!ALLOWED_TYPES.includes(file.type)) toast.error(`${file.name}: only JPG, PNG, WebP images and PDF files are allowed.`);
      else if (file.size > MAX_FILE_BYTES) toast.error(`${file.name} is larger than 8 MB.`);
      else if (file.size === 0) toast.error(`${file.name} is empty.`);
      else accepted.push(file);
    });
    if (accepted.length > room) toast.error(`Only ${room} more file${room === 1 ? '' : 's'} could be added.`);
    const items = accepted.slice(0, room).map((file) => ({
      id: newClientId(),
      file,
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      status: 'uploading',
      progress: 0,
    }));
    if (!items.length) return;
    setPending((prev) => [...prev, ...items]);
    items.forEach((item) => startUpload(item, activeBookingId));
  };

  const removePending = (id) => {
    uploadsRef.current.get(id)?.abort();
    uploadsRef.current.delete(id);
    setPending((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone?.previewUrl) URL.revokeObjectURL(gone.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const sendCurrent = () => {
    const text = newMessage.trim();
    if (!activeBookingId || !canSend) return;
    const attachments = readyAttachments.map((p) => p.data);
    const clientId = newClientId();
    stopTyping();
    setNewMessage('');
    stickRef.current = true;
    setMessages((prev) => [...prev, { _id: `local-${clientId}`, clientId, bookingId: activeBookingId, senderId: myId, message: text, attachments, createdAt: new Date().toISOString(), status: 'sending' }]);
    // uploaded files now belong to the message; only revoke local previews (do not abort)
    setPending((prev) => { prev.forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl)); return []; });
    deliver(activeBookingId, text, clientId, attachments);
  };

  const retryMessage = useCallback((msg) => {
    setMessages((prev) => prev.map((m) => (m.clientId === msg.clientId ? { ...m, status: 'sending' } : m)));
    deliver(msg.bookingId, msg.message, msg.clientId, msg.attachments);
  }, [deliver]);

  const openImage = useCallback((a) => setLightbox(a), []);
  const onMediaLoad = useCallback(() => {
    if (stickRef.current) messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, []);

  const discardMessage = useCallback((msg) => {
    setMessages((prev) => prev.filter((m) => !(m.clientId === msg.clientId && m.status)));
  }, []);

  const handleSendMessage = (e) => {
    e.preventDefault();
    sendCurrent();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      sendCurrent();
    }
  };

  const handleSelectChat = useCallback(
    (chat) => {
      setConversations((prev) => prev.map((c) => (c.bookingId === chat.bookingId ? { ...c, unreadCount: 0 } : c)));
      navigate(`/${rolePrefix}/chat/${chat.bookingId}`);
    },
    [rolePrefix, navigate]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return conversations.filter((c) => (c.otherUser?.name || '').toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const timeline = useMemo(() => {
    const out = [];
    let last = null;
    messages.forEach((msg, idx) => {
      const key = dayKey(msg.createdAt);
      if (key !== last) {
        out.push({ type: 'day', id: `day-${key}-${idx}`, label: dayLabel(msg.createdAt) });
        last = key;
      }
      const isMine = msg.senderId?._id === myId || msg.senderId === myId;
      out.push({ type: 'msg', id: msg._id || `m-${idx}`, msg, isMine });
    });
    return out;
  }, [messages, myId]);

  // Receipts are shown on the latest own message only (older ones are implied)
  const lastMineId = useMemo(() => {
    for (let i = timeline.length - 1; i >= 0; i -= 1) if (timeline[i].type === 'msg' && timeline[i].isMine) return timeline[i].id;
    return null;
  }, [timeline]);

  const isProvider = user?.role === 'provider';
  const hasActive = Boolean(activeBookingId);
  const closed = CLOSED.includes(activeChat?.status);

  const pickReply = useCallback((text) => {
    setNewMessage((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
    textareaRef.current?.focus();
  }, []);

  const onScroll = (e) => {
    const el = e.currentTarget;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  return (
    <div className="flex h-[calc(100dvh-8rem)] min-h-[30rem] overflow-hidden rounded-card border border-line bg-surface">
      {/* Conversation list */}
      <section
        aria-label="Conversations"
        className={cx('w-full flex-col border-r border-line md:flex md:w-80 lg:w-96', hasActive ? 'hidden' : 'flex')}
      >
        <div className="border-b border-line p-4">
          <h1 className="font-display text-h3 font-bold text-ink">Messages</h1>
          <div className="relative mt-3">
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input
              type="search"
              aria-label="Search conversations"
              placeholder="Search conversations"
              className="h-10 w-full rounded-control border border-line-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-3 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && conversations.length === 0 ? (
            <div className="space-y-4 p-4" role="status" aria-live="polite">
              <span className="sr-only">Loading conversations</span>
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton circle className="size-11 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-1/2" />
                    <Skeleton className="h-3 w-4/5" />
                  </div>
                </div>
              ))}
            </div>
          ) : listError && conversations.length === 0 ? (
            <EmptyState
              className="m-4 border-0"
              icon={AlertCircle}
              title="Could not load chats"
              description="Check your connection and try again."
              action={<Button variant="secondary" onClick={fetchConversations}>Retry</Button>}
            />
          ) : filteredConversations.length === 0 ? (
            <EmptyState
              className="m-4 border-0"
              icon={MessageSquare}
              title={searchQuery ? 'No matches' : 'No conversations yet'}
              description={searchQuery ? 'Try a different name.' : 'Chats appear here once you have a booking.'}
            />
          ) : (
            <ul>
              {filteredConversations.map((chat) => (
                <ConversationItem key={chat.bookingId} chat={chat} active={activeBookingId === chat.bookingId} onSelect={handleSelectChat} />
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Thread */}
      <section aria-label="Conversation" className={cx('min-w-0 flex-1 flex-col bg-bg md:flex', hasActive ? 'flex' : 'hidden')}>
        {activeChat ? (
          <>
            <header className="flex items-center gap-3 border-b border-line bg-surface px-3 py-3 sm:px-4">
              <button
                type="button"
                onClick={() => navigate(`/${rolePrefix}/chat`)}
                aria-label="Back to conversations"
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-ink-2 hover:bg-surface-2 md:hidden"
              >
                <ArrowLeft size={20} aria-hidden="true" />
              </button>
              <Avatar name={activeChat.otherUser?.name} size="sm" />
              <div className="min-w-0">
                <h2 className="truncate font-semibold text-ink">{activeChat.otherUser?.name}</h2>
                <p className="tnum truncate text-xs text-ink-3">Booking {activeChat.bookingId.slice(-6).toUpperCase()}</p>
              </div>
            </header>

            <div ref={scrollerRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5" role="log" aria-live="polite" aria-label="Messages">
              {messagesLoading ? (
                <div className="space-y-4" role="status">
                  <span className="sr-only">Loading messages</span>
                  <Skeleton className="h-12 w-3/5 rounded-2xl" />
                  <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
                  <Skeleton className="h-16 w-2/3 rounded-2xl" />
                  <Skeleton className="ml-auto h-10 w-2/5 rounded-2xl" />
                </div>
              ) : messagesError ? (
                <EmptyState
                  icon={AlertCircle}
                  title="Could not load messages"
                  description="Something went wrong while loading this conversation."
                  action={<Button variant="secondary" onClick={() => fetchMessages(activeBookingId)}>Retry</Button>}
                />
              ) : timeline.length === 0 ? (
                <div className="grid h-full place-items-center text-center">
                  <div>
                    <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-soft text-brand">
                      <MessageSquare size={26} aria-hidden="true" />
                    </span>
                    <p className="mt-4 font-semibold text-ink">No messages yet</p>
                    <p className="mt-1 text-sm text-ink-2">Say hello to start the conversation.</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {hasMore && (
                    <div className="flex justify-center">
                      <Button variant="secondary" size="sm" loading={loadingOlder} onClick={loadOlder}>Load earlier messages</Button>
                    </div>
                  )}
                  {timeline.map((item) =>
                    item.type === 'day' ? (
                      <div key={item.id} className="flex justify-center py-2">
                        <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-medium text-ink-3">{item.label}</span>
                      </div>
                    ) : (
                      <MessageBubble key={item.id} msg={item.msg} isMine={item.isMine} showReceipt={item.id === lastMineId} onRetry={retryMessage} onDiscard={discardMessage} onOpenImage={openImage} onMediaLoad={onMediaLoad} />
                    )
                  )}
                </div>
              )}
              {otherTyping && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-3" role="status" aria-live="polite">
                  <span className="flex gap-0.5" aria-hidden="true">
                    {[0, 1, 2].map((i) => <span key={i} className="size-1.5 animate-pulse rounded-full bg-ink-3" style={{ animationDelay: `${i * 150}ms` }} />)}
                  </span>
                  {activeChat?.otherUser?.name || 'They'} is typing
                </p>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="bg-surface">
              {!isConnected && (
                <p className="flex items-center justify-center gap-2 bg-warning-soft px-3 py-1.5 text-xs text-warning" role="status">
                  <WifiOff size={14} aria-hidden="true" />Reconnecting. Messages still send and will sync.
                </p>
              )}
              {closed ? (
                <p className="border-t border-line p-4 text-center text-sm text-ink-2">This booking is {activeChat.status}, so the conversation is read-only.</p>
              ) : (
                <>
                  {isProvider && <ChatQuickReplies onPick={pickReply} />}
                  {pending.length > 0 && (
                    <ul className="flex gap-2 overflow-x-auto border-t border-line px-3 pb-1 pt-3 sm:px-4" aria-label="Attachments to send">
                      {pending.map((p) => (
                        <li key={p.id} className="relative shrink-0">
                          <div
                            className={cx(
                              'flex h-16 w-32 items-center gap-2 overflow-hidden rounded-control border bg-surface-2 text-xs text-ink-2',
                              p.status === 'error' ? 'border-danger' : 'border-line'
                            )}
                          >
                            {p.previewUrl ? (
                              <img src={p.previewUrl} alt="" className="size-16 shrink-0 object-cover" />
                            ) : (
                              <FileText size={22} aria-hidden="true" className="ml-2.5 shrink-0 text-brand" />
                            )}
                            <span className="min-w-0 pr-1.5">
                              <span className="block truncate font-medium text-ink">{p.file.name}</span>
                              <span className={cx('block truncate', p.status === 'error' && 'text-danger')}>
                                {p.status === 'uploading' ? `Uploading ${p.progress}%` : p.status === 'error' ? 'Failed' : formatSize(p.file.size)}
                              </span>
                            </span>
                          </div>
                          {p.status === 'uploading' && (
                            <span className="absolute inset-x-0 bottom-0 h-1 overflow-hidden rounded-b-control bg-line" role="progressbar" aria-label={`Uploading ${p.file.name}`} aria-valuenow={p.progress} aria-valuemin={0} aria-valuemax={100}>
                              <span className="block h-full bg-brand-solid transition-[width]" style={{ width: `${p.progress}%` }} />
                            </span>
                          )}
                          {p.status === 'error' && (
                            <button
                              type="button"
                              onClick={() => startUpload(p, activeBookingId)}
                              aria-label={`Retry upload of ${p.file.name}`}
                              title={p.error || 'Retry upload'}
                              className="absolute -left-1.5 -top-1.5 grid size-6 cursor-pointer place-items-center rounded-full bg-danger text-white shadow"
                            >
                              <RotateCw size={12} aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removePending(p.id)}
                            aria-label={`Remove ${p.file.name}`}
                            className="absolute -right-1.5 -top-1.5 grid size-6 cursor-pointer place-items-center rounded-full bg-ink text-bg shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                          >
                            <X size={12} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {hasUploadError && (
                    <p className="px-3 pt-1 text-xs text-danger sm:px-4" role="alert">
                      {pending.find((p) => p.status === 'error')?.error || 'An upload failed'}. Retry or remove the file to send.
                    </p>
                  )}
                  <form onSubmit={handleSendMessage} className={cx('flex items-end gap-2 p-3 sm:p-4', pending.length === 0 && 'border-t border-line')}>
                    <input ref={fileInputRef} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={handleFiles} />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={pending.length >= MAX_ATTACHMENTS}
                      aria-label="Attach image or PDF"
                      title="Attach image or PDF (max 8 MB)"
                      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-control text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Paperclip size={20} aria-hidden="true" />
                    </button>
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      aria-label="Message"
                      placeholder="Type a message"
                      className="max-h-36 min-h-11 flex-1 resize-none rounded-control border border-line-strong bg-surface px-3.5 py-2.5 text-[0.95rem] text-ink placeholder:text-ink-3 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/20"
                      value={newMessage}
                      onChange={(e) => { setNewMessage(e.target.value); if (e.target.value.trim()) notifyTyping(); else stopTyping(); }}
                      onKeyDown={handleKeyDown}
                    />
                    <Button type="submit" disabled={!canSend} aria-label="Send message" className="size-11 shrink-0 !px-0">
                      <Send size={18} aria-hidden="true" />
                    </Button>
                  </form>
                  <p className="hidden px-4 pb-2 text-xs text-ink-3 sm:block">Enter to send, Shift+Enter for a new line. Images and PDFs up to 8 MB.</p>
                </>
              )}
            </div>
          </>
        ) : hasActive && loading ? (
          <div className="space-y-4 p-5" role="status">
            <span className="sr-only">Loading conversation</span>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-3/5 rounded-2xl" />
            <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
          </div>
        ) : (
          <div className="grid flex-1 place-items-center p-8 text-center">
            <div>
              <span className="mx-auto grid size-16 place-items-center rounded-full bg-brand-soft text-brand">
                <MessageSquare size={28} aria-hidden="true" />
              </span>
              <h2 className="mt-5 text-h3 font-semibold text-ink">Select a conversation</h2>
              <p className="mx-auto mt-1.5 max-w-xs text-sm text-ink-2">Choose a chat from the list to message your provider or customer.</p>
            </div>
          </div>
        )}
      </section>

      <Modal open={Boolean(lightbox)} onClose={() => setLightbox(null)} title={lightbox?.fileName || 'Image'} size="xl">
        {lightbox && (
          <div className="space-y-3">
            <img src={lightbox.fileUrl} alt={lightbox.fileName || 'Image attachment'} className="mx-auto max-h-[70vh] w-auto max-w-full rounded-control object-contain" />
            <p className="text-center text-sm">
              <a href={lightbox.fileUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-brand underline">Open original in a new tab</a>
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Chat;
