import api from './api';

/** Account self-service, sessions, saved addresses, time off and reports. */
export const accountAPI = {
  updateProfile: async (data) => (await api.put('/settings/profile', data)).data,
  verifyEmail: async (token) => (await api.post('/auth/verify-email', { token })).data,
  changeEmail: async (email, password) => (await api.put('/settings/email', { email, password })).data,
  downloadData: async () => (await api.get('/settings/download-data')).data,
  deleteAccount: async (password) => (await api.delete('/settings/account', { data: { password } })).data,

  listSessions: async () => (await api.get('/auth/sessions')).data,
  revokeSession: async (id) => (await api.delete(`/auth/sessions/${id}`)).data,

  listAddresses: async () => (await api.get('/seeker/addresses')).data,
  addAddress: async (data) => (await api.post('/seeker/addresses', data)).data,
  updateAddress: async (id, data) => (await api.put(`/seeker/addresses/${id}`, data)).data,
  deleteAddress: async (id) => (await api.delete(`/seeker/addresses/${id}`)).data,

  getTimeOff: async () => (await api.get('/profile/provider/time-off')).data,
  setTimeOff: async (days) => (await api.put('/profile/provider/time-off', { days })).data,

  /** targetType: review | booking | provider | seeker */
  report: async (targetType, targetId, reason, details) =>
    (await api.post('/reports', { targetType, targetId, reason, details })).data,
  myReports: async () => (await api.get('/reports/mine')).data,
};

/** Triggers a browser download of a JSON payload. */
export const saveJson = (payload, name) => {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
};

export default accountAPI;
