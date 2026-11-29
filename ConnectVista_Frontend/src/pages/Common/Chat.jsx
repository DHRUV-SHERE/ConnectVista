import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Send, Search, ArrowLeft, MessageSquare, AlertCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSocket } from '../../contexts/SocketContext';
import chatAPI from '../../services/chatService';
import toast from 'react-hot-toast';
import { Button, EmptyState, Skeleton, cx } from '../../components/ui';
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

const MessageBubble = memo(function MessageBubble({ msg, isMine, seen }) {
  return (
    <div className={cx('flex', isMine ? 'justify-end' : 'justify-start')}>
      <div
        className={cx(
          'max-w-[85%] rounded-2xl px-3.5 py-2 sm:max-w-[75%]',
          isMine ? 'rounded-br-md bg-brand-solid text-on-brand' : 'rounded-bl-md border border-line bg-surface text-ink'
        )}
      >
        <p className="whitespace-pre-wrap break-words text-[0.95rem] leading-snug">{msg.message}</p>
        <span className={cx('tnum mt-1 block text-right text-[0.6875rem]', isMine ? 'text-on-brand/75' : 'text-ink-3')}>
          {formatTime(msg.createdAt)}{isMine && seen ? ' · Seen' : ''}
        </span>
      </div>
    </div>
  );
});

const Chat = () => {
  const { bookingId: paramBookingId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { subscribe, socket } = useSocket();

  const [conversations, setConversations] = useState([]);
  const [activeBookingId, setActiveBookingId] = useState(paramBookingId || null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [activeChat, setActiveChat] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [listError, setListError] = useState(false);
  const [messagesError, setMessagesError] = useState(false);
  const [sending, setSending] = useState(false);

  const [otherTyping, setOtherTyping] = useState(false);

  const typingClearRef = useRef(null); // auto-clears the remote typing indicator
  const typingEmitRef = useRef({ active: false, timer: null }); // local debounce for stop_typing
  const activeIdRef = useRef(activeBookingId);
  useEffect(() => { activeIdRef.current = activeBookingId; }, [activeBookingId]);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  // Scroll to bottom of messages
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, otherTyping]);

  // Fetch all conversations
  const fetchConversations = async () => {
    try {
      setLoading(true);
      setListError(false);
      const response = await chatAPI.getConversations();
      if (response.success) {
        setConversations(response.data);

        // If we have a bookingId from params, find that conversation
        if (paramBookingId) {
          const active = response.data.find((c) => c.bookingId === paramBookingId);
          if (active) setActiveChat(active);
        }
      }
    } catch (error) {
      console.error('Error fetching conversations:', error);
      setListError(true);
      toast.error('Failed to load chats');
    } finally {
      setLoading(false);
    }
  };

  // Fetch messages for active chat
  const fetchMessages = async (bookingId) => {
    try {
      setMessagesLoading(true);
      setMessagesError(false);
      const response = await chatAPI.getMessages(bookingId);
      if (response.success) {
        setMessages(response.data);
      }
    } catch (error) {
      console.error('Error fetching messages:', error);
      setMessagesError(true);
      toast.error('Failed to load messages');
    } finally {
      setMessagesLoading(false);
    }
  };

  useEffect(() => {
    fetchConversations();
  }, [paramBookingId]);

  useEffect(() => {
    if (activeBookingId) {
      fetchMessages(activeBookingId);
    }
  }, [activeBookingId]);

  // Tell the server (and the other participant) that this chat has been read.
  const markRead = useCallback((bookingId) => {
    if (!bookingId) return;
    if (socket?.connected) socket.emit('mark_read', { bookingId });
    chatAPI.markRead(bookingId).catch(() => { /* non-critical */ });
  }, [socket]);

  // Opening a chat (or the socket coming up) marks it read.
  useEffect(() => {
    if (activeBookingId && !messagesLoading && !messagesError) markRead(activeBookingId);
  }, [activeBookingId, messagesLoading, messagesError, markRead]);

  // Typing indicator + read receipts from the other participant.
  useEffect(() => {
    if (!socket) return undefined;
    const onTyping = (d) => {
      if (d?.bookingId !== activeIdRef.current || d?.userId === user?.id) return;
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
      if (d?.bookingId !== activeIdRef.current || d?.readerId === user?.id) return;
      setMessages((prev) => prev.map((m) => (m.isRead ? m : { ...m, isRead: true, readAt: d.readAt })));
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
  }, [socket, user?.id]);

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

  // stop typing when switching chat / leaving
  useEffect(() => () => stopTyping(), [activeBookingId, stopTyping]);

  // Subscribe to real-time messages
  useEffect(() => {
    const unsubscribe = subscribe('chat:message', (data) => {
      // If message is for the currently open chat, add it to messages
      if (data.bookingId === activeBookingId) {
        setMessages((prev) => [...prev, data.message]);
        setOtherTyping(false);
        markRead(activeBookingId);
      } else {
        // Otherwise, update conversations list to show new message/unread
        fetchConversations();
        toast.success(`New message from ${data.senderName}`);
      }
    });

    return () => unsubscribe();
  }, [subscribe, activeBookingId, markRead]);

  // Grow the composer with its content
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [newMessage, activeBookingId]);

  const sendCurrent = async () => {
    if (!newMessage.trim() || !activeBookingId || sending) return;

    const messageContent = newMessage.trim();
    stopTyping();
    setNewMessage('');
    setSending(true);

    try {
      const response = await chatAPI.sendMessage({
        bookingId: activeBookingId,
        message: messageContent,
      });

      if (response.success) {
        setMessages((prev) => [...prev, response.data]);
        // Update last message in conversations list
        setConversations((prev) =>
          prev.map((c) =>
            c.bookingId === activeBookingId
              ? { ...c, lastMessage: messageContent, lastMessageTime: new Date().toISOString() }
              : c
          )
        );
      }
    } catch (error) {
      console.error('Error sending message:', error);
      toast.error('Failed to send message');
      setNewMessage(messageContent); // Restore message
    } finally {
      setSending(false);
    }
  };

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
      setActiveBookingId(chat.bookingId);
      setActiveChat(chat);
      setConversations((prev) => prev.map((c) => (c.bookingId === chat.bookingId ? { ...c, unreadCount: 0 } : c)));
      // Navigate with the correct role prefix
      const rolePrefix = user?.role === 'provider' ? 'service-provider' : user?.role === 'admin' ? 'admin' : 'user';
      navigate(`/${rolePrefix}/chat/${chat.bookingId}`);
    },
    [user?.role, navigate]
  );

  const filteredConversations = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return conversations.filter((c) => (c.otherUser?.name || '').toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const myId = user?.id;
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

  const lastMineId = useMemo(() => {
    for (let i = timeline.length - 1; i >= 0; i -= 1) if (timeline[i].type === 'msg' && timeline[i].isMine) return timeline[i].id;
    return null;
  }, [timeline]);

  const isProvider = user?.role === 'provider';
  const hasActive = Boolean(activeBookingId);

  const pickReply = useCallback((text) => {
    setNewMessage((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
    textareaRef.current?.focus();
  }, []);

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
                onClick={() => setActiveBookingId(null)}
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

            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5" role="log" aria-live="polite" aria-label="Messages">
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
                  {timeline.map((item) =>
                    item.type === 'day' ? (
                      <div key={item.id} className="flex justify-center py-2">
                        <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-medium text-ink-3">{item.label}</span>
                      </div>
                    ) : (
                      <MessageBubble key={item.id} msg={item.msg} isMine={item.isMine} seen={item.id === lastMineId && Boolean(item.msg.isRead)} />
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
              {isProvider && <ChatQuickReplies onPick={pickReply} disabled={sending} />}
              <form onSubmit={handleSendMessage} className="flex items-end gap-2 border-t border-line p-3 sm:p-4">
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
                <Button type="submit" loading={sending} disabled={!newMessage.trim()} aria-label="Send message" className="size-11 shrink-0 !px-0">
                  <Send size={18} aria-hidden="true" />
                </Button>
              </form>
              <p className="hidden px-4 pb-2 text-xs text-ink-3 sm:block">Enter to send, Shift+Enter for a new line</p>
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
    </div>
  );
};

export default Chat;
