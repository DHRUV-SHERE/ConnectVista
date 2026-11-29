import api from './api';

/** Notification preferences and session management for the signed-in seeker. */
export const seekerAccountAPI = {
  getNotificationPreferences: async () => (await api.get('/settings/notification-preferences')).data,
  updateNotificationPreferences: async (prefs) => (await api.put('/settings/notification-preferences', prefs)).data,
  logoutAll: async () => (await api.post('/auth/logout-all')).data,
};

export default seekerAccountAPI;
