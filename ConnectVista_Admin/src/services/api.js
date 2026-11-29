import axios from 'axios';

export const TOKEN_KEY = 'adminToken';
export const UNAUTHORIZED_EVENT = 'admin:unauthorized';

// Single axios instance for the whole admin app.
const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: {
    'Content-Type': 'application/json'
  }
});

API.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

API.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLoginCall = String(error.config?.url || '').includes('/auth/login');
    if (error.response?.status === 401 && !isLoginCall) {
      localStorage.removeItem(TOKEN_KEY);
      // AuthContext listens and routes to login without a full page reload.
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    return Promise.reject(error);
  }
);

/** Best human-readable message from an axios error. */
export const getErrorMessage = (err, fallback = 'Something went wrong. Please try again.') =>
  err?.response?.data?.message || (err?.code === 'ERR_NETWORK' ? 'Cannot reach the server. Check your connection.' : fallback);


// Auth
export const adminLogin = (credentials) => API.post('/auth/login', credentials);
export const adminLogout = () => {
  localStorage.removeItem(TOKEN_KEY);
  return Promise.resolve();
};

// Dashboard
export const getDashboardStats = () => API.get('/admin/stats/dashboard');

// Users
export const getUsers = (params) => API.get('/admin/users', { params });
export const getSeekers = (params) => API.get('/admin/seekers', { params });
export const getProviders = (params) => API.get('/admin/providers', { params });
export const updateUserStatus = (id, data) => API.patch(`/admin/users/${id}/status`, data);
export const bulkUserStatus = (data) => API.post('/admin/users/bulk-status', data);

// Bookings
export const getBookings = (params) => API.get('/admin/bookings', { params });

// Revenue
export const getRevenue = (params) => API.get('/admin/revenue', { params });

// Verifications
export const getVerifications = (params) => API.get('/admin/verifications', { params });
export const updateVerification = (id, data) => API.patch(`/admin/verifications/${id}`, data);
export const bulkVerification = (data) => API.post('/admin/verifications/bulk', data);
export const updateVerificationDocument = (id, docId, data) => API.patch(`/admin/verifications/${id}/documents/${docId}`, data);

// Review moderation
export const getAdminReviews = (params) => API.get('/admin/reviews', { params });
export const flagReview = (id, reason) => API.patch(`/admin/reviews/${id}/flag`, reason ? { reason } : {});
export const unflagReview = (id) => API.patch(`/admin/reviews/${id}/unflag`);
export const hideReview = (id, reason) => API.patch(`/admin/reviews/${id}/hide`, reason ? { reason } : {});
export const unhideReview = (id) => API.patch(`/admin/reviews/${id}/unhide`);
export const deleteReview = (id) => API.delete(`/admin/reviews/${id}`);

// Service catalog CRUD
export const getAdminServices = (params) => API.get('/admin/services', { params });
export const createAdminService = (data) => API.post('/admin/services', data);
export const updateAdminService = (id, data) => API.put(`/admin/services/${id}`, data);
export const deleteAdminService = (id) => API.delete(`/admin/services/${id}`);

// Admin notification feed
export const getAdminNotifications = (params) => API.get('/admin/notifications', { params });
export const markNotificationRead = (id) => API.patch(`/notifications/${id}/read`);

// Subscriptions (admin)
export const getSubscriptions = (params) => API.get('/subscriptions/all', { params });

// Platform settings (GET returns { global }, PATCH admin only)
export const getPlatformSettings = () => API.get('/settings');
export const updatePlatformSettings = (data) => API.patch('/settings', data);

export default API;
