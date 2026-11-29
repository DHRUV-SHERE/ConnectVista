import api from './api';

export const chatAPI = {
  /** Get all conversations for the current user */
  getConversations: async () => (await api.get('/chat/conversations')).data,

  /** Get messages for a specific booking */
  getMessages: async (bookingId) => (await api.get(`/chat/${bookingId}`)).data,

  /** Send a message: { bookingId, message, attachments } */
  /** Mark the other party's messages in this booking chat as read */
  markRead: async (bookingId) => (await api.post(`/chat/${bookingId}/read`)).data,

  sendMessage: async (messageData) => (await api.post('/chat/send', messageData)).data,
};

export default chatAPI;
