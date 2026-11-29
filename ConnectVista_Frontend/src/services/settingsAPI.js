import api from './api';

const storeFreshToken = (response) => {
  // a password change revokes every session and returns a fresh access token for this device
  const fresh = response.data?.data?.accessToken;
  if (fresh) {
    try { localStorage.setItem('accessToken', fresh); } catch { /* ignore */ }
  }
  return response.data;
};

export const settingsAPI = {
  getSettings: async () => (await api.get('/settings')).data,

  updateProfile: async (data) => (await api.put('/settings/profile', data)).data,

  changePassword: async (data) => storeFreshToken(await api.put('/settings/password', data)),

  getNotificationPreferences: async () => (await api.get('/settings/notification-preferences')).data,

  /** partial body: { channels?: {inApp,email,push,sms}, categories?: {booking,payment,review,promotion} } */
  updateNotificationPreferences: async (data) => (await api.put('/settings/notification-preferences', data)).data,

  /** Revokes every session. Caller must clear local session and redirect to login. */
  logoutAll: async () => (await api.post('/auth/logout-all')).data,

  downloadData: async () => (await api.get('/settings/download-data')).data,
};

export default settingsAPI;
