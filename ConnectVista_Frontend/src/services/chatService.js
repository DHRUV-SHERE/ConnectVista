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

  /**
   * Upload one image/PDF attachment (max 8 MB) for a booking chat. Resolves to
   * { success, data: { fileUrl, fileType, fileName, size } } - pass that object in `attachments` when sending.
   */
  uploadAttachment: async (bookingId, file, { onProgress, signal } = {}) => {
    const form = new FormData();
    form.append('file', file);
    const res = await api.post(`/chat/${bookingId}/upload`, form, {
      timeout: 120000,
      signal,
      onUploadProgress: (e) => { if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100)); },
    });
    return res.data;
  },

  /** Send a message: { bookingId, message, attachments?, clientId }. Re-sending the same clientId is idempotent. */
  sendMessage: async (messageData) => (await api.post('/chat/send', messageData)).data,
};

export default chatAPI;
