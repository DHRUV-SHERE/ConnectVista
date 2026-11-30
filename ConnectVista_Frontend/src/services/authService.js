import api from './api';

const authService = {
  signupSeeker: async (userData) => {
    const response = await api.post('/auth/signup', {
      ...userData,
      role: 'seeker'
    });
    return response.data;
  },

  signupProvider: async (userData) => {
    const response = await api.post('/auth/signup', {
      ...userData,
      role: 'provider'
    });
    return response.data;
  },

  login: async (email, password) => {
    const response = await api.post('/auth/login', { email, password });
    return response.data;
  },

  logout: async () => {
    const response = await api.post('/auth/logout');
    return response.data;
  },

  refreshToken: async () => {
    const response = await api.post('/auth/refresh-token');
    return response.data;
  },

  getProfile: async () => {
    const response = await api.get('/auth/profile');
    return response.data;
  },

  updateProfile: async (profileData) => {
    const response = await api.put('/auth/profile', profileData);
    return response.data;
  },

  changePassword: async (currentPassword, newPassword) => {
    const response = await api.put('/auth/change-password', {
      currentPassword,
      newPassword
    });
    // the server revoked every session and issued a fresh access token for this device
    const fresh = response.data?.data?.accessToken;
    if (fresh) { try { localStorage.setItem('accessToken', fresh); } catch { /* ignore */ } }
    return response.data;
  },

  forgotPassword: async (email) => {
    const response = await api.post('/auth/forgot-password', { email });
    return response.data;
  },

  resetPassword: async (token, password) => {
    const response = await api.post('/auth/reset-password', { token, password });
    return response.data;
  }
};

export default authService;