import api from './api';

export const chatAPI = {
  /** Conversations for the current user (with unread counts and last message) */
  getConversations: async () => (await api.get('/chat/conversations')).data,

  /**
   * Messages of a booking, oldest first. params: { limit, before: messageId (older page), after: messageId (resync) }.
   * Response: { success, data: Message[], pagination: { hasMore } }
   */
  getMessages: async (bookingId, params) => (await api.get(`/chat/${bookingId}`, { params })).data,

  /** Mark the other party's messages in this booking chat as read */
  markRead: async (bookingId) => (await api.post(`/chat/${bookingId}/read`)).data,

  /** Send a message: { bookingId, message, clientId }. Re-sending the same clientId is idempotent. */
  sendMessage: async (messageData) => (await api.post('/chat/send', messageData)).data,
};

export default chatAPI;
